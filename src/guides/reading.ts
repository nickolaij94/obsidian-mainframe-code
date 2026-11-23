import { MarkdownRenderChild, type MarkdownPostProcessor } from 'obsidian';
import { isRendered, renderCobolBlock } from '../cobol/reading';
import { guideClasses, langFromClassList, type MainframeLang } from '../languages';
import { FIT_SIZE_VAR, fitSizePx, horizontalPadding } from './fit';

/**
 * Reading view (and rendered widgets such as callouts in Live Preview):
 * mark COBOL/JCL `pre` elements so styles.css can draw the column guides,
 * keep their font small enough that 80 columns fit, and render COBOL with
 * the plugin's own highlighting.
 */
export const readingViewGuides: MarkdownPostProcessor = (el, ctx) => {
	el.querySelectorAll<HTMLElement>('pre > code[class*="language-"]').forEach((code) => {
		const lang = langFromClassList(code.classList);
		const pre = code.parentElement;
		if (!lang || !pre) return;
		pre.classList.add(...guideClasses(lang));
		if (lang === 'cobol') renderCobolBlock(code);
		ctx.addChild(new CodeBlockChild(pre, code, lang));
	});
};

/**
 * Lives as long as the rendered block:
 * - re-fits the font whenever the block's width changes;
 * - for COBOL, re-applies our highlighting if Obsidian's Prism pass
 *   (which runs after post-processors) replaces it.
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
		this.resizeObserver = new ResizeObserver(() => this.fit());
		this.resizeObserver.observe(this.pre);

		if (this.lang === 'cobol') {
			this.mutationObserver = new MutationObserver(() => {
				if (!isRendered(this.code)) renderCobolBlock(this.code);
			});
			this.mutationObserver.observe(this.code, { childList: true });
			// In case Prism already ran between the post-processor and now.
			renderCobolBlock(this.code);
		}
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
