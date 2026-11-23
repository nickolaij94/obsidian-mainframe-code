import { indicatorKind, lineClasses } from './areas';
import { cobolSegments } from './segments';

/**
 * Re-render a Reading view COBOL block with the same segments the editor
 * uses (src/cobol/segments.ts), so all three views look the same.
 *
 * Output per line:
 *   <span class="mfc-cobol mfc-line [mfc-line-comment…]">
 *     <span class="mfc-seq">000100</span> <span class="mfc-t-keyword">DIVISION</span>…
 *   </span>
 */
export function renderCobolBlock(code: HTMLElement) {
	if (isRendered(code)) return;
	const text = (code.textContent ?? '').replace(/\n$/, '');
	const lines = text.split('\n');

	const fragment = createFragment();
	lines.forEach((lineText, i) => {
		const lineEl = createSpan({ cls: ['mfc-cobol', 'mfc-line', ...lineClasses(indicatorKind(lineText))] });
		let pos = 0;
		for (const seg of cobolSegments(lineText)) {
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
