import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import { fenceLangAt } from '../preview/blocks';

/**
 * Column tab stops for ```cobol and ```jcl blocks, like ISPF tabs: Tab moves
 * to the next stop, Shift+Tab back to the previous one. Free of Obsidian so
 * it can be tested on its own; src/guides/tab-key.ts binds the keys.
 *
 * Stops are 0-based offsets in the line (column - 1): the first column
 * after each guide, plus every 4 columns through COBOL Area B so nested
 * levels and PICTURE clauses line up.
 */

const areaB = Array.from({ length: 15 }, (_, i) => 15 + 4 * i); // columns 16, 20 ... 72

export const COBOL_STOPS: readonly number[] = [6, 7, 11, ...areaB, 72];
export const JCL_STOPS: readonly number[] = [2, 10, 16, 71, 72];

const STOPS: Record<string, readonly number[]> = { cobol: COBOL_STOPS, jcl: JCL_STOPS };

/**
 * The edit for Tab (dir 1) or Shift+Tab (dir -1), or null to leave the key
 * to Obsidian: when any range is a selection, or any cursor is outside the
 * body of a ```cobol or ```jcl block. Past the last stop (or at column 1
 * for Shift+Tab) the key is still taken, so no tab character goes in.
 */
export function tabTransaction(state: EditorState, dir: 1 | -1, langOf: (name: string) => string | null): TransactionSpec | null {
	const ranges = state.selection.ranges;
	if (ranges.some((r) => !r.empty)) return null;

	const lineNos = ranges.map((r) => state.doc.lineAt(r.head).number);
	const lines: string[] = [];
	for (const text of state.doc.iterLines(1, Math.max(...lineNos) + 1)) lines.push(text);
	const stopsFor = lineNos.map((n) => {
		const name = fenceLangAt(lines, n - 1);
		const lang = name === null ? null : langOf(name);
		return lang === null ? undefined : STOPS[lang];
	});
	if (stopsFor.some((s) => s === undefined)) return null;

	let k = 0;
	const spec = state.changeByRange((range) => {
		const stops = stopsFor[k++]!;
		const line = state.doc.lineAt(range.head);
		const col = range.head - line.from;
		if (dir === 1) {
			const next = stops.find((s) => s > col);
			if (next === undefined) return { range };
			return {
				changes: { from: range.head, insert: ' '.repeat(next - col) },
				range: EditorSelection.cursor(line.from + next),
			};
		}
		if (col === 0) return { range };
		const prev = [...stops].reverse().find((s) => s < col) ?? 0;
		if (/^ *$/.test(line.text.slice(prev, col))) {
			return { changes: { from: line.from + prev, to: range.head }, range: EditorSelection.cursor(line.from + prev) };
		}
		return { range: EditorSelection.cursor(line.from + prev) };
	});
	return { ...spec, scrollIntoView: true, userEvent: 'input' };
}
