import { MarkdownRenderChild, type MarkdownPostProcessorContext, type Plugin } from 'obsidian';
import { langFromName } from '../languages';
import { findPreviewBlocks, type PreviewBlock } from './blocks';
import { buildPreview, type PreviewModel } from './model';
import { renderPanel } from './panel';

type PreviewHook = (el: HTMLElement, ctx: MarkdownPostProcessorContext, pre: HTMLElement, code: HTMLElement) => void;

function modelFor(block: PreviewBlock): PreviewModel {
	return buildPreview({
		code: block.code,
		format: block.lang === 'cobol-free' ? 'free' : 'fixed',
		names: block.names,
		sample: block.sample?.text,
		extraSample: block.extraSample,
	});
}

/** Hook for COBOL blocks in Reading view: adds a layout panel under ` ```cobol preview ` blocks. */
export function createReadingPreview(plugin: Plugin): PreviewHook {
	return (el, ctx, pre) => {
		const info = ctx.getSectionInfo(el);
		if (!info) return;
		const block = findPreviewBlocks(info.text.split('\n'), langFromName).find((b) => b.fenceLine === info.lineStart);
		if (!block) return;

		const next = pre.nextElementSibling;
		if (next?.classList.contains('mfc-preview')) next.remove();

		const model = modelFor(block);
		const panel = renderPanel(model);
		pre.insertAdjacentElement('afterend', panel);
		ctx.addChild(new PreviewPanelChild(plugin, panel, ctx.sourcePath, block, JSON.stringify(model)));
	};
}

/** Keeps the panel in step with the note: re-renders when its block's model changes. */
class PreviewPanelChild extends MarkdownRenderChild {
	constructor(
		private readonly plugin: Plugin,
		private readonly panel: HTMLElement,
		private readonly sourcePath: string,
		private readonly block: PreviewBlock,
		private lastModel: string,
	) {
		super(panel);
	}

	onload() {
		this.registerEvent(
			this.plugin.app.metadataCache.on('changed', (file, data) => {
				if (file.path !== this.sourcePath) return;
				const found = findPreviewBlocks(data.split('\n'), langFromName).find((b) => b.code === this.block.code);
				if (!found) return;
				const model = modelFor(found);
				const json = JSON.stringify(model);
				if (json === this.lastModel) return;
				this.lastModel = json;
				this.panel.replaceChildren(...Array.from(renderPanel(model).childNodes));
			}),
		);
	}
}
