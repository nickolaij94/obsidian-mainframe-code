import type { EditorState, TransactionSpec } from '@codemirror/state';
import { closesFence, type FenceInfo, isOpeningFence, parseFence } from './blocks';

/**
 * New ```cobol preview blocks: pressing Enter at the end of the opening
 * fence writes the section header in Area A, so the user starts at the
 * 01 levels. Free of Obsidian so it can be tested on its own.
 */

/** The header as it sits in a fixed-format line: column 8, Area A. */
export const WS_HEADER = '       WORKING-STORAGE SECTION.';

/** Blank sequence and indicator areas: the cursor lands in column 8. */
const AREA_A = '       ';

/** The fence on this line when it is a ```cobol preview fence, else null. Cheap: most lines are not fences. */
function cobolPreviewFence(text: string, langOf: (name: string) => string | null): FenceInfo | null {
	const info = parseFence(text.replace(/\r$/, ''));
	return info && info.preview && langOf(info.lang) === 'cobol' ? info : null;
}

/**
 * Text for Enter at the end of line `at` to insert, or null to leave Enter
 * alone. Only a top-level ```cobol preview fence of a new, empty block
 * qualifies: after it come only blank lines, then the closing fence or the
 * end of the note. A block with code after a blank first line is left alone.
 */
export function headerInsert(lines: string[], at: number, langOf: (name: string) => string | null): string | null {
	const line = lines[at];
	if (line === undefined) return null;
	const info = cobolPreviewFence(line, langOf);
	if (!info) return null;
	let k = at + 1;
	while (k < lines.length && lines[k]!.trim() === '') k++;
	if (k < lines.length && !closesFence(lines[k]!, info.marker)) return null;
	if (!isOpeningFence(lines, at)) return null;
	return `\n${WS_HEADER}\n${AREA_A}`;
}

/**
 * The edit Enter makes instead of a plain newline, or null to leave Enter to
 * the editor. Needs one cursor, no selection, at the end of its line. A line
 * that is not a cobol preview fence costs one fence test; for a fence, the
 * note is read only up to the first non-blank line after it.
 */
export function headerTransaction(state: EditorState, langOf: (name: string) => string | null): TransactionSpec | null {
	const ranges = state.selection.ranges;
	if (ranges.length !== 1 || !ranges[0]!.empty) return null;
	const head = ranges[0]!.head;
	const line = state.doc.lineAt(head);
	if (head !== line.to || !cobolPreviewFence(line.text, langOf)) return null;
	const lines: string[] = [];
	for (const text of state.doc.iterLines(1, line.number + 1)) lines.push(text);
	for (let n = line.number + 1; n <= state.doc.lines; n++) {
		const text = state.doc.line(n).text;
		lines.push(text);
		if (text.trim() !== '') break;
	}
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
