import { MarkdownRenderChild, type MarkdownPostProcessor, type MarkdownPostProcessorContext } from 'obsidian';
import { isRendered, renderBlock } from '../render-block';
import { blockClasses, isFixedFormat, langFromClassList, rulerOn, type MainframeLang } from '../languages';
import type { createReadingPreview, SectionLines } from '../preview/reading';
import { addReadingRuler, rulerWanted } from './ruler';
import { FIT_SIZE_VAR, fitSizePx, horizontalPadding } from './fit';

/**
 * Reading view (and rendered widgets such as callouts in Live Preview):
 * mark COBOL/JCL `pre` elements so styles.css can draw the column guides,
 * keep their font small enough that 80 columns fit, and render them with
 * the plugin's own highlighting.
 */
export const createReadingViewGuides = (preview: ReturnType<typeof createReadingPreview>): MarkdownPostProcessor => (el, ctx) => {
	// The section's note text, split at most once per section.
	let section: SectionLines | null | undefined;
	const sectionLines = () => (section === undefined ? (section = linesOf(el, ctx)) : section);
	el.querySelectorAll<HTMLElement>('pre > code[class*="language-"]').forEach((code) => {
		const lang = langFromClassList(code.classList);
		const pre = code.parentElement;
		if (!lang || !pre) return;
		pre.classList.add(...blockClasses(lang));
		renderBlock(code, lang);
		const s = rulerOn() ? null : sectionLines();
		if (rulerWanted(lang, s ? (s.lines[s.lineStart] ?? null) : null, rulerOn())) addReadingRuler(pre);
		ctx.addChild(new CodeBlockChild(pre, code, lang));
		if (lang === 'cobol' || lang === 'cobol-free') preview(ctx, pre, sectionLines());
	});
};

/** The note's lines and this section's line range, when Obsidian can tell us. */
function linesOf(el: HTMLElement, ctx: MarkdownPostProcessorContext): SectionLines | null {
	try {
		const info = ctx.getSectionInfo(el);
		return info ? { lines: info.text.split('\n'), lineStart: info.lineStart, lineEnd: info.lineEnd } : null;
	} catch {
		return null;
	}
}

/**
 * Lives as long as the rendered block:
 * - re-fits the font whenever the block's width changes;
 * - re-applies our highlighting if Obsidian's Prism pass (which runs
 *   after post-processors) replaces it.
 */
class CodeBlockChild extends MarkdownRenderChild {
	private resizeObserver: ResizeObserver | null = null;
	private mutationObserver: MutationObserver | null = null;

	constructor(
		private readonly pre: HTMLElement,
		private readonly code: HTMLElement,
		private readonly lang: MainframeLang,
	) {
		super(pre);
	}

	onload() {
		if (isFixedFormat(this.lang)) {
			this.resizeObserver = new ResizeObserver(() => this.fit());
			this.resizeObserver.observe(this.pre);
		}

		this.mutationObserver = new MutationObserver(() => {
			if (!isRendered(this.code)) renderBlock(this.code, this.lang);
		});
		this.mutationObserver.observe(this.code, { childList: true });
		// In case Prism already ran between the post-processor and now.
		renderBlock(this.code, this.lang);
	}

	onunload() {
		this.resizeObserver?.disconnect();
		this.resizeObserver = null;
		this.mutationObserver?.disconnect();
		this.mutationObserver = null;
	}

	private fit() {
		const available = this.pre.clientWidth - horizontalPadding(this.pre) - horizontalPadding(this.code);
		const px = fitSizePx(available, this.code);
		if (px !== null) this.pre.setCssProps({ [FIT_SIZE_VAR]: `${px}px` });
	}
}
