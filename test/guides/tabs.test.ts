import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { COBOL_STOPS, JCL_STOPS, tabTransaction } from '../../src/guides/tabs';

const table: Record<string, string> = { cobol: 'cobol', cbl: 'cobol', 'cobol-free': 'cobol-free', jcl: 'jcl' };
const langOf = (n: string): string | null => table[n.toLowerCase()] ?? null;

/**
 * Presses Tab (1) or Shift+Tab (-1) with cursors at the given document
 * offsets. Returns the new doc and each cursor's offset within its line,
 * or 'pass' when the key is left to Obsidian.
 */
function press(doc: string, cursors: number[], dir: 1 | -1) {
	const state = EditorState.create({
		doc,
		selection: EditorSelection.create(cursors.map((c) => EditorSelection.cursor(c))),
		extensions: EditorState.allowMultipleSelections.of(true),
	});
	const spec = tabTransaction(state, dir, langOf);
	if (spec === null) return 'pass' as const;
	const after = state.update(spec).state;
	return {
		doc: after.doc.toString(),
		cols: after.selection.ranges.map((r) => r.head - after.doc.lineAt(r.head).from),
	};
}

/** Offset of column `col` (0-based) on line `n` (1-based) of `doc`. */
const at = (doc: string, n: number, col: number) => doc.split('\n').slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0) + col;

const block = (lang: string, body: string) => `\`\`\`${lang}\n${body}\n\`\`\``;

describe('stops', () => {
	it('puts COBOL stops after each guide, then every 4 columns', () => {
		expect(COBOL_STOPS).toEqual([6, 7, 11, 15, 19, 23, 27, 31, 35, 39, 43, 47, 51, 55, 59, 63, 67, 71, 72]);
	});

	it('puts JCL stops after each guide', () => {
		expect(JCL_STOPS).toEqual([2, 10, 16, 71, 72]);
	});
});

describe('Tab', () => {
	it('moves through the COBOL stops from column 1', () => {
		let doc = block('cobol', '');
		const cols: number[] = [];
		let cursor = at(doc, 2, 0);
		for (let i = 0; i < 4; i++) {
			const r = press(doc, [cursor], 1);
			if (r === 'pass') throw new Error('passed');
			doc = r.doc;
			cols.push(r.cols[0]!);
			cursor = at(doc, 2, r.cols[0]!);
		}
		expect(cols).toEqual([6, 7, 11, 15]);
		expect(doc.split('\n')[1]).toBe(' '.repeat(15));
	});

	it('pushes the text after the cursor to the right', () => {
		const doc = block('cobol', 'ABC');
		expect(press(doc, [at(doc, 2, 0)], 1)).toEqual({ doc: block('cobol', '      ABC'), cols: [6] });
	});

	it('moves through the JCL stops', () => {
		const doc = block('jcl', '//A');
		const r = press(doc, [at(doc, 2, 3)], 1);
		expect(r).toEqual({ doc: block('jcl', '//A       '), cols: [10] });
	});

	it('works for an alias with preview', () => {
		const doc = block('cbl preview', '');
		expect(press(doc, [at(doc, 2, 0)], 1)).toEqual({ doc: block('cbl preview', '      '), cols: [6] });
	});

	it('does nothing past the last stop, without inserting a tab', () => {
		const body = 'X'.repeat(72);
		const doc = block('cobol', body);
		expect(press(doc, [at(doc, 2, 72)], 1)).toEqual({ doc, cols: [72] });
	});

	it('moves every cursor on its own line', () => {
		const doc = block('cobol', '\n');
		const r = press(doc, [at(doc, 2, 0), at(doc, 3, 0)], 1);
		expect(r).toEqual({ doc: block('cobol', '      \n      '), cols: [6, 6] });
	});
});

describe('Shift+Tab', () => {
	it('deletes spaces back to the previous stop', () => {
		const doc = block('cobol', `${' '.repeat(11)}X`);
		expect(press(doc, [at(doc, 2, 11)], -1)).toEqual({ doc: block('cobol', '       X'), cols: [7] });
	});

	it('only moves the cursor when text is in the way', () => {
		const doc = block('cobol', '       05  A');
		expect(press(doc, [at(doc, 2, 12)], -1)).toEqual({ doc, cols: [11] });
	});

	it('goes back to column 1 before the first stop', () => {
		const doc = block('jcl', '  ');
		expect(press(doc, [at(doc, 2, 2)], -1)).toEqual({ doc: block('jcl', ''), cols: [0] });
	});

	it('does nothing at column 1', () => {
		const doc = block('cobol', 'X');
		expect(press(doc, [at(doc, 2, 0)], -1)).toEqual({ doc, cols: [0] });
	});
});

describe('leaves Tab to Obsidian', () => {
	it.each([
		['on the fence line', block('cobol', ''), (d: string) => [at(d, 1, 3)]],
		['in a cobol-free block', block('cobol-free', ''), (d: string) => [at(d, 2, 0)]],
		['on a list item', '- item', () => [0]],
		['in another language block', block('python', ''), (d: string) => [at(d, 2, 0)]],
		['on the line after a block', `${block('cobol', '')}\nafter`, (d: string) => [at(d, 4, 0)]],
		['with a cursor outside a block', `- item\n${block('cobol', '')}`, (d: string) => [0, at(d, 3, 0)]],
	])('%s', (_case, doc, cursors) => {
		expect(press(doc, cursors(doc), 1)).toBe('pass');
		expect(press(doc, cursors(doc), -1)).toBe('pass');
	});

	it('with selected text', () => {
		const doc = block('cobol', 'ABC');
		const state = EditorState.create({ doc, selection: EditorSelection.single(at(doc, 2, 0), at(doc, 2, 2)) });
		expect(tabTransaction(state, 1, langOf)).toBeNull();
	});
});
