import type { MarkdownPostProcessor } from 'obsidian';
import { guideClasses, langFromClassList } from '../languages';

/**
 * Reading view (and rendered widgets such as callouts in Live Preview):
 * mark COBOL/JCL `pre` elements so styles.css can draw the column guides.
 */
export const readingViewGuides: MarkdownPostProcessor = (el) => {
	el.querySelectorAll<HTMLElement>('pre > code[class*="language-"]').forEach((code) => {
		const lang = langFromClassList(code.classList);
		const pre = code.parentElement;
		if (lang && pre) pre.classList.add(...guideClasses(lang));
	});
};
