import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it, vi } from 'vitest';
import { headerInsert, headerTransaction, WS_HEADER } from '../../src/preview/header';

const table: Record<string, string> = { cobol: 'cobol', cbl: 'cobol', 'cobol-free': 'cobol-free', jcl: 'jcl' };
const langOf = (n: string): string | null => table[n.toLowerCase()] ?? null;

const INSERT = '\n       WORKING-STORAGE SECTION.\n       ';

describe('headerInsert', () => {
	it('puts the header in column 8', () => {
		expect(WS_HEADER.indexOf('W')).toBe(7);
	});

	it.each([
		['at the end of the note', ['```cobol preview'], 0],
		['before a blank line', ['```cobol preview', ''], 0],
		['before the closing fence', ['```cobol preview', '```'], 0],
		['for a tilde fence with an alias and names', ['~~~cbl preview=H1,DETAIL', '~~~'], 0],
		['with other fence words', ['```cobol ruler preview'], 0],
		['before blank lines and the closing fence', ['```cobol preview', '', '', '```'], 0],
		['before blank lines at the end of the note', ['```cobol preview', '', ''], 0],
	])('inserts the header %s', (_case, lines, at) => {
		expect(headerInsert(lines, at, langOf)).toBe(INSERT);
	});

	it.each([
		['a cobol fence without preview', ['```cobol'], 0],
		['free-format COBOL', ['```cobol-free preview'], 0],
		['JCL', ['```jcl preview'], 0],
		['a quoted fence', ['> ```cobol preview'], 0],
		['a block that already has code', ['```cobol preview', '01 R PIC X.'], 0],
		['a block whose next line is a different fence marker', ['```cobol preview', '~~~'], 0],
		['a list item', ['- item'], 0],
		['a block with code after a blank first line', ['```cobol preview', '', '       01 R.', '```'], 0],
		['a fence-like line inside another block', ['```markdown', '```cobol preview', '```'], 1],
		['a closing fence', ['```cobol preview', '01 X.', '```'], 2],
	])('leaves Enter alone on %s', (_case, lines, at) => {
		expect(headerInsert(lines, at, langOf)).toBeNull();
	});
});

describe('headerTransaction', () => {
	const doc = '```cobol preview\n```';
	const fenceEnd = '```cobol preview'.length;
	const stateWith = (selection: EditorSelection) =>
		EditorState.create({ doc, selection, extensions: EditorState.allowMultipleSelections.of(true) });

	it('writes the header and leaves the cursor in column 8 of the next line', () => {
		const state = stateWith(EditorSelection.single(fenceEnd));
		const spec = headerTransaction(state, langOf);
		expect(spec).not.toBeNull();
		const after = state.update(spec!).state;
		expect(after.doc.toString()).toBe('```cobol preview\n       WORKING-STORAGE SECTION.\n       \n```');
		const head = after.selection.main.head;
		const line = after.doc.lineAt(head);
		expect(line.number).toBe(3);
		expect(head - line.from).toBe(7);
	});

	it('leaves Enter alone with the cursor in the middle of the fence', () => {
		expect(headerTransaction(stateWith(EditorSelection.single(5)), langOf)).toBeNull();
	});

	it('leaves Enter alone with a selection', () => {
		expect(headerTransaction(stateWith(EditorSelection.single(3, fenceEnd)), langOf)).toBeNull();
	});

	it('leaves an existing block whose first line is blank alone', () => {
		const state = EditorState.create({ doc: '```cobol preview\n\n       01 R.\n```', selection: { anchor: fenceEnd } });
		expect(headerTransaction(state, langOf)).toBeNull();
	});

	it('reads only the line under the cursor when it is not a fence', () => {
		const doc = Array.from({ length: 2000 }, (_, i) => `line ${i}`).join('\n');
		const at = doc.indexOf('line 1000') + 'line 1000'.length;
		const state = EditorState.create({ doc, selection: { anchor: at } });
		const line = vi.spyOn(state.doc, 'line');
		const iterLines = vi.spyOn(state.doc, 'iterLines');
		expect(headerTransaction(state, langOf)).toBeNull();
		expect(line.mock.calls.length + iterLines.mock.calls.length).toBe(0);
	});

	it('leaves Enter alone with several cursors', () => {
		const two = EditorSelection.create([EditorSelection.cursor(fenceEnd), EditorSelection.cursor(doc.length)]);
		expect(headerTransaction(stateWith(two), langOf)).toBeNull();
	});
});
