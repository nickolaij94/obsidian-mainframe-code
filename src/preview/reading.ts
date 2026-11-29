import { MarkdownRenderChild, type MarkdownPostProcessorContext, type Plugin } from 'obsidian';
import { langFromName } from '../languages';
import { type CobolFence, findCobolFences, findPreviewBlocks, parseFence, type PreviewBlock } from './blocks';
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
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n')
		.replace(/\n+$/, '');

const codeOf = (pre: Element) => normalized(pre.querySelector('code')?.textContent ?? '');

/**
 * The rendered quote holding `pre` (outermost callout or blockquote), or,
 * while Obsidian renders it on its own, the detached tree it sits in.
 */
function containerOf(pre: HTMLElement): Element | null {
	let box = pre.closest('.callout, blockquote');
	while (box) {
		const up = box.parentElement?.closest('.callout, blockquote') ?? null;
		if (!up) return box;
		box = up;
	}
	if (pre.isConnected) return null;
	let root: Element = pre;
	while (root.parentElement) root = root.parentElement;
	return root;
}

/**
 * The note's COBOL block that `pre` shows, when its section does not start
 * at the fence (a block inside a callout or blockquote, rendered on its
 * own). Matches by code against every COBOL block, with or without
 * `preview`, and by position among blocks with the same code. Returns
 * nothing when it cannot tell which block this is: no panel beats the
 * wrong panel.
 */
function locateFence(fences: CobolFence[], pre: HTMLElement, section: SectionLines | null): CobolFence | undefined {
	const code = codeOf(pre);
	let same = fences.filter((f) => normalized(f.code) === code);
	if (section) same = same.filter((f) => f.fenceLine >= section.lineStart && f.closeLine <= section.lineEnd);
	if (same.length === 1) return same[0];
	if (!section || same.length === 0) return undefined;
	const box = containerOf(pre);
	if (!box) return undefined;
	const rendered = Array.from(box.querySelectorAll<HTMLElement>('pre')).filter((p) => p.querySelector('code') && codeOf(p) === code);
	if (rendered.length !== same.length) return undefined;
	return same[rendered.indexOf(pre)];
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
		const fence = locateFence(findCobolFences(lines, langFromName), pre, section);
		if (!fence?.preview) return;
		const blocks = findPreviewBlocks(lines, langFromName);
		const block = blocks.find((b) => b.fenceLine === fence.fenceLine);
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
