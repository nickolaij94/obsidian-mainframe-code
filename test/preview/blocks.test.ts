import { describe, expect, it } from 'vitest';
import { fenceLangAt, plainSource, findCodeFences, findPreviewBlocks, findQuotedFence, isOpeningFence, normalizeCode, parseFence } from '../../src/preview/blocks';

const table: Record<string, string> = { cobol: 'cobol', cbl: 'cobol', 'cobol-free': 'cobol-free', jcl: 'jcl' };
const langOf = (n: string): string | null => table[n.toLowerCase()] ?? null;

describe('parseFence', () => {
	it('reads preview and names', () => {
		expect(parseFence('```cobol preview')).toMatchObject({ lang: 'cobol', preview: true, marker: '```' });
		expect(parseFence('```cbl preview=h1,detail-line')).toMatchObject({
			lang: 'cbl',
			preview: true,
			names: ['H1', 'DETAIL-LINE'],
		});
		expect(parseFence('```cobol previews')?.preview).toBe(false);
		expect(parseFence('```cobol Ruler preview')?.words).toEqual(['ruler', 'preview']);
		expect(parseFence('```jcl ruler')?.words).toEqual(['ruler']);
		expect(parseFence('```cobol preview ruler')).toMatchObject({ preview: true, words: ['preview', 'ruler'] });
	});

	it('rejects indented and quoted fences', () => {
		expect(parseFence('> ```cobol preview')).toBeNull();
		expect(parseFence('  ```cobol preview')).toBeNull();
	});
});

describe('findPreviewBlocks', () => {
	it('pairs a preview block with the next sample block', () => {
		const blocks = findPreviewBlocks(
			['# T', '```cobol preview', '01 R PIC X.', '```', 'text', '```cobol-sample', 'R', '```'],
			langOf,
		);
		expect(blocks).toHaveLength(1);
		expect(blocks[0]).toMatchObject({ fenceLine: 1, closeLine: 3, code: '01 R PIC X.', lang: 'cobol', extraSample: false });
		expect(blocks[0]!.sample).toEqual({ fenceLine: 5, closeLine: 7, text: 'R' });
	});

	it('does not pair across another block', () => {
		const blocks = findPreviewBlocks(
			['```cobol preview', 'A', '```', '```jcl', 'X', '```', '```cobol-sample', 'R', '```'],
			langOf,
		);
		expect(blocks[0]!.sample).toBeUndefined();
	});

	it('flags a second sample block', () => {
		const blocks = findPreviewBlocks(
			['```cobol preview', 'A', '```', '```cobol-sample', 'R', '```', '```cobol-sample', 'S', '```'],
			langOf,
		);
		expect(blocks[0]!.extraSample).toBe(true);
	});

	it('handles tilde and longer fences', () => {
		expect(findPreviewBlocks(['~~~cobol preview', 'A', '~~~'], langOf)).toHaveLength(1);
		expect(findPreviewBlocks(['````cobol preview', 'A', '```'], langOf)).toEqual([]);
	});

	it('ignores unclosed blocks and blocks without preview', () => {
		expect(findPreviewBlocks(['```cobol preview', 'A'], langOf)).toEqual([]);
		expect(findPreviewBlocks(['```cobol', 'A', '```'], langOf)).toEqual([]);
	});

	it('carries names and cobol-free', () => {
		const [b] = findPreviewBlocks(['```cobol-free preview=a', 'A', '```'], langOf);
		expect(b).toMatchObject({ lang: 'cobol-free', names: ['A'] });
	});

	it('handles CRLF lines', () => {
		const note = ['```cobol preview', '01 R PIC X.', '```', '```cobol-sample', 'R', '```'].join('\r\n');
		const [b] = findPreviewBlocks(note.split('\n'), langOf);
		expect(b!.code).toBe('01 R PIC X.');
		expect(b!.sample!.text).toBe('R');
	});

	it('lets an unclosed fence swallow the rest of the note', () => {
		expect(findPreviewBlocks(['````md', '```cobol preview', 'A', '```'], langOf)).toEqual([]);
	});

	it('scans many unclosed fences quickly', () => {
		const start = Date.now();
		expect(findPreviewBlocks(Array.from({ length: 20000 }, () => '```js'), langOf)).toEqual([]);
		expect(Date.now() - start).toBeLessThan(200);
	});

	it('matches preview case-insensitively', () => {
		expect(parseFence('```cobol Preview')?.preview).toBe(true);
		expect(parseFence('```cobol PREVIEW=a,b')?.names).toEqual(['A', 'B']);
	});
});

describe('final review fixes (blocks)', () => {
	it('accepts a closing fence indented up to 3 spaces', () => {
		const [b] = findPreviewBlocks(['```cobol preview', '01 R PIC X.', '   ```', 'after'], langOf);
		expect(b).toMatchObject({ fenceLine: 0, closeLine: 2, code: '01 R PIC X.' });
		expect(findPreviewBlocks(['```cobol preview', '01 R PIC X.', '    ```'], langOf)).toEqual([]);
	});
});

describe('blocks inside callouts and blockquotes', () => {
	it('finds a preview block in a callout and strips the quote marker', () => {
		const [b] = findPreviewBlocks(
			['> [!note] C', '> ```cobol preview', '>        01  R PIC X.', '> ```', 'after'],
			langOf,
		);
		expect(b).toMatchObject({ fenceLine: 1, closeLine: 3, code: '       01  R PIC X.', quoted: true });
	});

	it('marks top-level blocks as not quoted', () => {
		const [b] = findPreviewBlocks(['```cobol preview', '01 R PIC X.', '```'], langOf);
		expect(b?.quoted).toBe(false);
	});

	it('pairs a quoted sample block and handles nested quotes', () => {
		const [b] = findPreviewBlocks(
			['>> ```cobol preview', '>> 01 R PIC X.', '>>```', '>> ```cobol-sample', '>> R: R = "A"', '>> ```'],
			langOf,
		);
		expect(b).toMatchObject({ code: '01 R PIC X.', quoted: true, sample: { text: 'R: R = "A"' } });
	});

	it('does not run a quoted fence past the end of the quote', () => {
		const blocks = findPreviewBlocks(
			['> ```cobol preview', '> 01 R PIC X.', 'outside', '```cobol preview', '01 S PIC X.', '```'],
			langOf,
		);
		expect(blocks.map((b) => b.code)).toEqual(['01 S PIC X.']);
	});

	it('keeps a quote character inside a top-level block', () => {
		const [b] = findPreviewBlocks(['```cobol preview', '> 01 R PIC X.', '```'], langOf);
		expect(b?.code).toBe('> 01 R PIC X.');
	});
});

describe('review fixes (quoted blocks)', () => {
	it('tells callouts from plain blockquotes', () => {
		const [c] = findPreviewBlocks(['> [!note] C', '> ```cobol preview', '> 01 R PIC X.', '> ```'], langOf);
		expect(c?.callout).toBe(true);
		const [q] = findPreviewBlocks(['> Some text', '>', '> ```cobol preview', '> 01 R PIC X.', '> ```'], langOf);
		expect(q).toMatchObject({ quoted: true, callout: false });
		const [t] = findPreviewBlocks(['```cobol preview', '01 R PIC X.', '```'], langOf);
		expect(t?.callout).toBe(false);
	});

	it('does not rescan the body of a quoted fence left open', () => {
		const lines = ['> ~~~cobol', '> ```cobol preview', '> 01 R PIC X.', '> ```', 'outside'];
		expect(findPreviewBlocks(lines, langOf)).toEqual([]);
	});

	it('lists every COBOL and JCL fence, with or without preview', () => {
		const fences = findCodeFences(
			['> ```cobol', '> 01 A PIC X.', '> ```', '```cbl preview', '01 B PIC X.', '```', '```jcl', '//J JOB', '```'],
			langOf,
		);
		expect(fences).toEqual([
			{ fenceLine: 0, closeLine: 2, code: '01 A PIC X.', preview: false, quoted: true },
			{ fenceLine: 3, closeLine: 5, code: '01 B PIC X.', preview: true, quoted: false },
			{ fenceLine: 6, closeLine: 8, code: '//J JOB', preview: false, quoted: false },
		]);
	});
});

describe('findQuotedFence (no section info: match the whole rendered quote)', () => {
	const note = [
		'> [!note] Callout',
		'> ```cobol preview',
		'> 01 CALL-REC PIC X.',
		'> ```',
		'',
		'> [!note] Plain',
		'> ```cobol',
		'> 01 CALL-REC PIC X.',
		'> ```',
		'',
		'> [!example] First',
		'> ```cobol preview',
		'> 01 DUP-REC PIC X.',
		'> ```',
		'> ```cobol-sample',
		'> DUP-REC = "FIRST"',
		'> ```',
		'',
		'> [!example] Second',
		'> ```cobol preview',
		'> 01 DUP-REC PIC X.',
		'> ```',
		'> ```cobol-sample',
		'> DUP-REC = "SECOND"',
		'> ```',
	];
	const quote = (calloutType: string | null, title: string | null, codes: string[], index = 0) => ({
		calloutType,
		title,
		codes,
		index,
	});

	it('tells same-code callouts apart by their other blocks', () => {
		const first = findQuotedFence(note, langOf, quote('example', 'First', ['01 DUP-REC PIC X.', 'DUP-REC = "FIRST"']));
		expect(first).toMatchObject({ fenceLine: 11, preview: true });
		const second = findQuotedFence(note, langOf, quote('example', 'Second', ['01 DUP-REC PIC X.', 'DUP-REC = "SECOND"']));
		expect(second).toMatchObject({ fenceLine: 19, preview: true });
	});

	it('falls back to the callout title when the blocks are identical', () => {
		expect(findQuotedFence(note, langOf, quote('note', 'Callout', ['01 CALL-REC PIC X.']))).toMatchObject({
			fenceLine: 1,
			preview: true,
		});
		expect(findQuotedFence(note, langOf, quote('note', 'Plain', ['01 CALL-REC PIC X.']))).toMatchObject({
			fenceLine: 6,
			preview: false,
		});
	});

	it('gives nothing when it still cannot tell', () => {
		expect(findQuotedFence(note, langOf, quote(null, null, ['01 CALL-REC PIC X.']))).toBeUndefined();
		expect(findQuotedFence(note, langOf, quote('note', 'Other', ['01 CALL-REC PIC X.']))).toBeUndefined();
		expect(findQuotedFence(note, langOf, quote('example', 'First', ['01 DUP-REC PIC X.']))).toBeUndefined();
	});

	it('picks either of two callouts that would show the same panel', () => {
		const twins = ['> [!note]', '> ```cobol preview', '> 01 R PIC X.', '> ```', '', '> [!note]', '> ```cobol preview', '> 01 R PIC X.', '> ```'];
		expect(findQuotedFence(twins, langOf, quote('note', 'Note', ['01 R PIC X.']))).toMatchObject({
			preview: true,
			twins: true,
		});
		expect(findQuotedFence(note, langOf, quote('note', 'Callout', ['01 CALL-REC PIC X.']))?.twins).toBeUndefined();
	});

	it('does not trust a title with markup, which renders differently', () => {
		const marked = [
			'> [!note] Layout',
			'> ```cobol preview',
			'> 01 R PIC X.',
			'> ```',
			'',
			'> [!note] **Layout**',
			'> ```cobol',
			'> 01 R PIC X.',
			'> ```',
		];
		// B renders its title as "Layout" too: it must not take A's panel.
		expect(findQuotedFence(marked, langOf, quote('note', 'Layout', ['01 R PIC X.']))).toBeUndefined();
	});

	it('only returns COBOL and JCL blocks, at the rendered position', () => {
		const mixed = ['> [!note] N', '> ```jcl', '> //A JOB', '> ```', '> ```cobol preview', '> 01 R PIC X.', '> ```', '> ```text', '> x', '> ```'];
		const codes = ['//A JOB', '01 R PIC X.', 'x'];
		expect(findQuotedFence(mixed, langOf, quote('note', 'N', codes, 0))).toMatchObject({ fenceLine: 1, preview: false });
		expect(findQuotedFence(mixed, langOf, quote('note', 'N', codes, 2))).toBeUndefined();
		expect(findQuotedFence(mixed, langOf, quote('note', 'N', codes, 1))).toMatchObject({ fenceLine: 4 });
	});

	it('normalizes code the way the rendered block is read', () => {
		expect(normalizeCode('a  \r\nb\n\n')).toBe('a\nb');
	});
});

describe('fenceLangAt (is the cursor inside a code block?)', () => {
	const note = ['text', '```cobol', '01 A PIC X.', '```', 'between', '~~~~ jcl title', '//A JOB', '~~~~', '```cbl'];

	it('names the block whose body holds the line', () => {
		expect(fenceLangAt(note, 2)).toBe('cobol');
		expect(fenceLangAt(note, 6)).toBe('jcl');
	});

	it('gives null on fences and outside blocks', () => {
		for (const line of [0, 1, 3, 4, 5, 7]) expect(fenceLangAt(note, line)).toBeNull();
	});

	it('treats an unclosed block as running to the end of the note', () => {
		expect(fenceLangAt([...note, '', '01 B PIC X.'], 10)).toBe('cbl');
		expect(fenceLangAt([...note, ''], 9)).toBe('cbl');
	});

	it('needs a matching closing fence, like Markdown', () => {
		const lines = ['````cobol', '```', '01 A PIC X.', '````', 'after'];
		expect(fenceLangAt(lines, 2)).toBe('cobol');
		expect(fenceLangAt(lines, 4)).toBeNull();
	});

	it('ignores fences inside other code blocks and quoted blocks', () => {
		expect(fenceLangAt(['```markdown', '```cobol', 'x', '```', 'y'], 2)).toBe('markdown');
		expect(fenceLangAt(['> ```cobol', '> 01 A PIC X.', '> ```'], 1)).toBeNull();
	});

	it('handles CRLF lines', () => {
		expect(fenceLangAt(['```cobol\r', '01 A\r', '```\r'], 1)).toBe('cobol');
	});
});

describe('plainSource (text pasted into a block)', () => {
	it('uses LF and plain spaces', () => {
		const nbsp = String.fromCharCode(0xa0);
		expect(plainSource(`${nbsp}${nbsp}01${nbsp}A.\r\n05 B.\r05 C.`)).toBe('  01 A.\n05 B.\n05 C.');
	});

	it('leaves other text alone, including 00a0', () => {
		expect(plainSource("01 R PIC X VALUE '00a0'.")).toBe("01 R PIC X VALUE '00a0'.");
	});
});

describe('JCL preview blocks', () => {
	it('collects every sortin block above, nearest first, then one right after', () => {
		const lines = [
			'```sortin',
			'OLD',
			'```',
			'```sortin dsn=my.data lrecl=20',
			'NEW',
			'```',
			'```jcl preview',
			'  SORT FIELDS=COPY',
			'```',
			'```sortin recfm=fb',
			'AFTER',
			'```',
		];
		const [block] = findPreviewBlocks(lines, langOf);
		expect(block).toMatchObject({ lang: 'jcl', fenceLine: 6, code: '  SORT FIELDS=COPY' });
		expect(block!.inputs).toEqual([
			{ text: 'NEW', dsn: 'MY.DATA', lrecl: 20 },
			{ text: 'OLD' },
			{ text: 'AFTER', recfm: 'FB' },
		]);
	});

	it('shares one sortin block between several jobs and ignores JCL without preview', () => {
		const lines = ['```sortin', 'R', '```', '```jcl preview', 'A', '```', 'text', '```jcl', 'B', '```', '```jcl preview', 'C', '```'];
		const blocks = findPreviewBlocks(lines, langOf);
		expect(blocks.map((b) => [b.code, b.inputs])).toEqual([
			['A', [{ text: 'R' }]],
			['C', [{ text: 'R' }]],
		]);
	});
});

describe('isOpeningFence', () => {
	const lines = ['# T', '```cobol', '01 R.', '```', '```markdown', '```cobol preview', '```', '~~~jcl'];

	it('is true on an opening fence', () => {
		expect(isOpeningFence(lines, 1)).toBe(true);
	});

	it('is false on its closing fence', () => {
		expect(isOpeningFence(lines, 3)).toBe(false);
	});

	it('is false on a fence-like line inside another block', () => {
		expect(isOpeningFence(lines, 5)).toBe(false);
	});

	it('is true on the next opener after a closed block', () => {
		expect(isOpeningFence(lines, 4)).toBe(true);
		expect(isOpeningFence(lines, 7)).toBe(true);
	});

	it('is false outside any fence', () => {
		expect(isOpeningFence(lines, 0)).toBe(false);
		expect(isOpeningFence(lines, 2)).toBe(false);
	});
});
