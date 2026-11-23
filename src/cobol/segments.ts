import { areaRanges, ID_START, IND_END, indicatorKind, type AreaRange } from './areas';
import { tokenizeCobolLine } from './tokenize';

/**
 * Everything that gets a class in one COBOL line, for both views:
 *
 *   - the column areas (sequence, indicator, identification), and
 *   - token classes `mfc-t-<style>` for Areas A/B (cols 8-72).
 *
 * Reading view turns these into spans; the editor turns them into mark
 * decorations. Using one function keeps the two views identical.
 *
 * Token styles come from the classic CodeMirror COBOL mode: keyword,
 * builtin, atom, number, string, comment, link (the period). Other
 * non-space text gets `mfc-t-plain` so the editor's own colours never
 * show through. Comment lines get a single `mfc-t-comment` body.
 *
 * Returned segments are sorted and do not overlap.
 */
export function cobolSegments(text: string): AreaRange[] {
	const segments = areaRanges(text);
	const bodyEnd = Math.min(text.length, ID_START);

	if (text.length > IND_END) {
		if (indicatorKind(text) === 'comment') {
			segments.push({ from: IND_END, to: bodyEnd, cls: 'mfc-t-comment' });
		} else {
			for (const token of tokenizeCobolLine(text)) {
				const from = Math.max(token.from, IND_END);
				const to = Math.min(token.to, bodyEnd);
				if (from >= to) continue;
				if (token.style) segments.push({ from, to, cls: `mfc-t-${token.style}` });
				else if (text.slice(from, to).trim()) segments.push({ from, to, cls: 'mfc-t-plain' });
			}
		}
	}
	return segments.sort((a, b) => a.from - b.from);
}
