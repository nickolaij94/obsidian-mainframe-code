import type { EditorState, TransactionSpec } from '@codemirror/state';
import { closesFence, isOpeningFence, parseFence } from './blocks';

/**
 * New ```cobol preview blocks: pressing Enter at the end of the opening
 * fence writes the section header in Area A, so the user starts at the
 * 01 levels. Free of Obsidian so it can be tested on its own.
 */

/** The header as it sits in a fixed-format line: column 8, Area A. */
export const WS_HEADER = '       WORKING-STORAGE SECTION.';

/** Blank sequence and indicator areas: the cursor lands in column 8. */
const AREA_A = '       ';

/**
 * Text for Enter at the end of line `at` to insert, or null to leave Enter
 * alone. Only a top-level ```cobol preview fence of a new, empty block
 * qualifies: its next line is missing, blank, or the closing fence.
 */
export function headerInsert(lines: string[], at: number, langOf: (name: string) => string | null): string | null {
	const line = lines[at];
	if (line === undefined) return null;
	// Cheap test first: most lines are not fences.
	const info = parseFence(line.replace(/\r$/, ''));
	if (!info || !info.preview || langOf(info.lang) !== 'cobol') return null;
	const next = lines[at + 1];
	if (next !== undefined && next.trim() !== '' && !closesFence(next, info.marker)) return null;
	if (!isOpeningFence(lines, at)) return null;
	return `\n${WS_HEADER}\n${AREA_A}`;
}

/**
 * The edit Enter makes instead of a plain newline, or null to leave Enter to
 * the editor. Needs one cursor, no selection, at the end of its line. Only
 * the lines up to the one after the cursor are read, not the whole note.
 */
export function headerTransaction(state: EditorState, langOf: (name: string) => string | null): TransactionSpec | null {
	const ranges = state.selection.ranges;
	if (ranges.length !== 1 || !ranges[0]!.empty) return null;
	const head = ranges[0]!.head;
	const line = state.doc.lineAt(head);
	if (head !== line.to) return null;
	const lines: string[] = [];
	for (let n = 1; n <= Math.min(line.number + 1, state.doc.lines); n++) lines.push(state.doc.line(n).text);
	const insert = headerInsert(lines, line.number - 1, langOf);
	if (insert === null) return null;
	return {
		changes: { from: head, insert },
		selection: { anchor: head + insert.length },
		scrollIntoView: true,
		// The same user event as CodeMirror's own Enter, so undo treats it alike.
		userEvent: 'input',
	};
}
