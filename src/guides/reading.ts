import { MarkdownRenderChild, type MarkdownPostProcessor } from 'obsidian';
import { guideClasses, langFromClassList } from '../languages';
import { FIT_SIZE_VAR, fitSizePx, horizontalPadding } from './fit';

/**
 * Reading view (and rendered widgets such as callouts in Live Preview):
 * mark COBOL/JCL `pre` elements so styles.css can draw the column guides,
 * and keep their font small enough that 80 columns fit.
 */
export const readingViewGuides: MarkdownPostProcessor = (el, ctx) => {
	el.querySelectorAll<HTMLElement>('pre > code[class*="language-"]').forEach((code) => {
		const lang = langFromClassList(code.classList);
		const pre = code.parentElement;
		if (!lang || !pre) return;
		pre.classList.add(...guideClasses(lang));
		ctx.addChild(new FitToWidth(pre, code));
	});
};

/** Re-fits the font whenever the block's width changes; stops when the block is unloaded. */
class FitToWidth extends MarkdownRenderChild {
	private observer: ResizeObserver | null = null;

	constructor(
		private readonly pre: HTMLElement,
		private readonly code: HTMLElement,
	) {
		super(pre);
	}

	onload() {
		this.observer = new ResizeObserver(() => this.fit());
		this.observer.observe(this.pre);
	}

	onunload() {
		this.observer?.disconnect();
		this.observer = null;
	}

	private fit() {
		const available = this.pre.clientWidth - horizontalPadding(this.pre) - horizontalPadding(this.code);
		const px = fitSizePx(available, this.code);
		if (px !== null) this.pre.setCssProps({ [FIT_SIZE_VAR]: `${px}px` });
	}
}
