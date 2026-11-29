import { MarkdownRenderChild, type MarkdownPostProcessorContext, type Plugin } from 'obsidian';
import { langFromName } from '../languages';
import { findPreviewBlocks, parseFence, type PreviewBlock } from './blocks';
import { buildPreview, type PreviewModel } from './model';
import { renderPanel } from './panel';

/** The note's lines and the line range of the section being rendered. */
export interface SectionLines {
	lines: string[];
	lineStart: number;
	lineEnd: number;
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

/** Block text as compared between the note and the rendered `pre`. */
const normalized = (text: string) =>
	text
		.replace(/\r/g, '')
		.replace(/\n$/, '')
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n');

/**
 * A block inside a callout or blockquote. Obsidian renders the quote's
 * content separately, so the section (if Obsidian gives one) starts at the
 * quote, not at the fence. Match the quoted preview block by its code,
 * preferring one inside the section.
 */
function findQuoted(blocks: PreviewBlock[], pre: HTMLElement, section: SectionLines | null): PreviewBlock | undefined {
	const code = normalized(pre.querySelector('code')?.textContent ?? '');
	const matches = blocks.filter((b) => b.quoted && normalized(b.code) === code);
	if (!section) return matches[0];
	return matches.find((b) => b.fenceLine >= section.lineStart && b.closeLine <= section.lineEnd) ?? matches[0];
}

/** Hook for COBOL blocks in Reading view: adds a layout panel under ` ```cobol preview ` blocks. */
export function createReadingPreview(plugin: Plugin): PreviewHook {
	const attach = (ctx: MarkdownPostProcessorContext, pre: HTMLElement, blocks: PreviewBlock[], block: PreviewBlock) => {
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
	};

	const attachQuoted = (
		ctx: MarkdownPostProcessorContext,
		pre: HTMLElement,
		lines: string[],
		section: SectionLines | null,
	) => {
		// Cheap guard: most notes have no preview block at all.
		if (!lines.some((l) => /preview/i.test(l))) return;
		const blocks = findPreviewBlocks(lines, langFromName);
		const block = findQuoted(blocks, pre, section);
		if (block) attach(ctx, pre, blocks, block);
	};

	return (ctx, pre, section) => {
		try {
			const fence = section ? parseFence(section.lines[section.lineStart] ?? '') : null;
			if (section && fence) {
				// A top-level block: the section starts at its fence.
				if (!fence.preview) return;
				const blocks = findPreviewBlocks(section.lines, langFromName);
				const block = blocks.find((b) => b.fenceLine === section.lineStart);
				if (block) attach(ctx, pre, blocks, block);
				return;
			}
			// Otherwise the block sits inside a callout or blockquote.
			if (section) {
				attachQuoted(ctx, pre, section.lines, section);
				return;
			}
			const file = plugin.app.vault.getFileByPath(ctx.sourcePath);
			if (!file) return;
			plugin.app.vault
				.cachedRead(file)
				.then((text) => {
					try {
						attachQuoted(ctx, pre, text.split('\n'), null);
					} catch (error) {
						reportFailure(error);
					}
				})
				.catch(reportFailure);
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
