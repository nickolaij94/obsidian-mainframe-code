import { MarkdownRenderChild, type MarkdownPostProcessorContext, type Plugin } from 'obsidian';
import { langFromName } from '../languages';
import { findPreviewBlocks, parseFence, type PreviewBlock } from './blocks';
import { buildPreview, type PreviewModel } from './model';
import { renderPanel } from './panel';

/** The note's lines and the first line of the section being rendered. */
export interface SectionLines {
	lines: string[];
	lineStart: number;
}

type PreviewHook = (ctx: MarkdownPostProcessorContext, pre: HTMLElement, section: SectionLines | null) => void;

const children = new WeakMap<HTMLElement, MarkdownRenderChild>();

function modelFor(block: PreviewBlock): PreviewModel {
	return buildPreview({
		code: block.code,
		format: block.lang === 'cobol-free' ? 'free' : 'fixed',
		names: block.names,
		sample: block.sample?.text,
		extraSample: block.extraSample,
	});
}

const sameCode = (a: PreviewBlock, b: PreviewBlock) => a.code === b.code && a.lang === b.lang;

function reportFailure(error: unknown) {
	console.error('Mainframe Code Blocks: layout preview failed', error);
}

/** Hook for COBOL blocks in Reading view: adds a layout panel under ` ```cobol preview ` blocks. */
export function createReadingPreview(plugin: Plugin): PreviewHook {
	return (ctx, pre, section) => {
		try {
			if (!section) return;
			const { lines, lineStart } = section;
			if (!parseFence(lines[lineStart] ?? '')?.preview) return;
			const blocks = findPreviewBlocks(lines, langFromName);
			const block = blocks.find((b) => b.fenceLine === lineStart);
			if (!block) return;
			const occurrence = blocks.filter((b) => b.fenceLine < block.fenceLine && sameCode(b, block)).length;

			const model = modelFor(block);
			const panel = renderPanel(model);

			const next = pre.nextElementSibling;
			if (next?.instanceOf(HTMLElement) && next.classList.contains('mfc-preview')) {
				const old = children.get(next);
				old?.unload();
				next.remove();
			}
			pre.insertAdjacentElement('afterend', panel);
			const child = new PreviewPanelChild(plugin, panel, ctx.sourcePath, block, occurrence, JSON.stringify(model));
			children.set(panel, child);
			ctx.addChild(child);
		} catch (error) {
			reportFailure(error);
		}
	};
}

/** Keeps the panel in step with the note: re-renders when its block's model changes. */
class PreviewPanelChild extends MarkdownRenderChild {
	constructor(
		private readonly plugin: Plugin,
		private readonly panel: HTMLElement,
		private readonly sourcePath: string,
		private readonly block: PreviewBlock,
		private readonly occurrence: number,
		private lastModel: string,
	) {
		super(panel);
	}

	onload() {
		this.registerEvent(
			this.plugin.app.metadataCache.on('changed', (file, data) => {
				if (file.path !== this.sourcePath) return;
				try {
					const found = findPreviewBlocks(data.split('\n'), langFromName).filter((b) => sameCode(b, this.block))[
						this.occurrence
					];
					if (!found) return;
					const model = modelFor(found);
					const json = JSON.stringify(model);
					if (json === this.lastModel) return;
					this.lastModel = json;
					this.panel.replaceChildren(...Array.from(renderPanel(model).childNodes));
				} catch (error) {
					reportFailure(error);
				}
			}),
		);
	}
}
