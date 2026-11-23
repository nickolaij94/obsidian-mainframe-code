import { createHighlighter } from './highlight';
import type { MainframeLang } from './languages';

/**
 * Re-render a Reading view code block with the plugin's highlighting, using
 * the same line highlighter as the editor so all three views match.
 *
 * Output per line:
 *   <span class="mfc-line [line classes]">
 *     <span class="mfc-seq">000100</span> <span class="mfc-t-keyword">DIVISION</span>…
 *   </span>
 */
export function renderBlock(code: HTMLElement, lang: MainframeLang) {
	if (isRendered(code)) return;
	const text = (code.textContent ?? '').replace(/\n$/, '');
	const lines = text.split('\n');
	const highlighter = createHighlighter(lang);

	const fragment = createFragment();
	lines.forEach((lineText, i) => {
		const { segments, lineClasses } = highlighter.line(lineText);
		const lineEl = createSpan({ cls: ['mfc-line', ...lineClasses] });
		let pos = 0;
		for (const seg of segments) {
			if (seg.from > pos) lineEl.appendText(lineText.slice(pos, seg.from));
			lineEl.createSpan({ cls: seg.cls, text: lineText.slice(seg.from, seg.to) });
			pos = seg.to;
		}
		if (pos < lineText.length) lineEl.appendText(lineText.slice(pos));
		fragment.appendChild(lineEl);
		if (i < lines.length - 1) fragment.appendText('\n');
	});

	code.empty();
	code.appendChild(fragment);
}

/** True if the block currently shows our rendering (Obsidian's Prism pass may replace it). */
export function isRendered(code: HTMLElement): boolean {
	return code.firstElementChild?.classList.contains('mfc-line') ?? false;
}
