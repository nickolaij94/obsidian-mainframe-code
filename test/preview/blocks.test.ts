import { describe, expect, it } from 'vitest';
import { findCobolFences, findPreviewBlocks, parseFence } from '../../src/preview/blocks';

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

	it('lists every COBOL fence, with or without preview', () => {
		const fences = findCobolFences(
			['> ```cobol', '> 01 A PIC X.', '> ```', '```cbl preview', '01 B PIC X.', '```', '```jcl', '//J JOB', '```'],
			langOf,
		);
		expect(fences).toEqual([
			{ fenceLine: 0, closeLine: 2, code: '01 A PIC X.', preview: false, quoted: true },
			{ fenceLine: 3, closeLine: 5, code: '01 B PIC X.', preview: true, quoted: false },
		]);
	});
});
