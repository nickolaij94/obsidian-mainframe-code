import { describe, expect, it } from 'vitest';
import { extractSource } from '../../src/preview/source';
import { tokenize } from '../../src/preview/tokenize';

/** Builds a line with `text` starting at column 8 and `id` at column 73. */
const fixed = (seq: string, ind: string, text: string, id = '') =>
	seq + ind + (id ? text.padEnd(65) + id : text);

const words = (src: string) => tokenize([{ text: src, line: 1 }]).map((t) => `${t.kind}:${t.text}`);

describe('extractSource fixed', () => {
	it('keeps columns 8 to 72', () => {
		const r = extractSource(fixed('000100', ' ', '01  HEADING-1.', 'RPT00010'), 'fixed');
		expect(r.lines).toEqual([{ text: '01  HEADING-1.'.padEnd(65), line: 1 }]);
		expect(r.warnings).toEqual([]);
	});

	it('drops comment and debug lines and blanks short lines', () => {
		const block = [
			fixed('000100', '*', 'COMMENT'),
			fixed('000200', '/', 'PAGE'),
			fixed('000300', 'D', 'DEBUG'),
			fixed('000400', 'd', 'DEBUG'),
			'abc',
		].join('\n');
		expect(extractSource(block, 'fixed').lines).toEqual([{ text: '', line: 5 }]);
	});

	it('joins continued literals through column 72', () => {
		const l1 = fixed('000200', ' ', "    05 FILLER PIC X(70) VALUE 'ABCDEFGHIJ");
		const l2 = fixed('000300', '-', "    'KLMNOP'.");
		const { lines } = extractSource(l1 + '\n' + l2, 'fixed');
		const toks = tokenize(lines);
		const first = l1.slice(7, 72);
		const quoteAt = first.indexOf("'");
		const expected = 'ABCDEFGHIJ'.padEnd(72 - 7 - quoteAt - 1) + 'KLMNOP';
		const lit = toks.find((t) => t.kind === 'literal')!;
		expect(lit.text).toBe(expected);
		expect(toks[toks.length - 1].kind).toBe('period');
	});

	it('pads middle continuation segments to column 72', () => {
		const t1 = "    05 F PIC X(90) VALUE 'AAAA";
		const l1 = fixed('000100', ' ', t1);
		const l2 = fixed('000200', '-', "    'BBBB");
		const l3 = fixed('000300', '-', "    'CCCC'.");
		const { lines } = extractSource([l1, l2, l3].join('\n'), 'fixed');
		const lit = tokenize(lines).find((t) => t.kind === 'literal')!;
		const seg1 = 'AAAA'.padEnd(65 - (t1.indexOf("'") + 1));
		const seg2 = 'BBBB'.padEnd(65 - 5);
		expect(lit.text).toBe(seg1 + seg2 + 'CCCC');
		expect(lit.text.length).toBe(65 - 26 + 60 + 4);
	});

	it('warns on a continuation without an open literal', () => {
		const r = extractSource(fixed('000100', ' ', '05 X.') + '\n' + fixed('000200', '-', "'A'."), 'fixed');
		expect(r.lines).toHaveLength(2);
		expect(r.warnings).toHaveLength(1);
	});

	it('expands tabs with one warning', () => {
		const r = extractSource('\tPIC\n\tX', 'fixed');
		expect(r.warnings).toEqual([{ message: 'Tab characters expanded to 8 columns', line: 1 }]);
		expect(r.lines[0].text.indexOf('PIC')).toBe(1); // column 9
	});
});

describe('extractSource free', () => {
	it('removes *> comments outside literals', () => {
		const { lines } = extractSource('       05 X PIC X. *> note\n  VALUE "*> kept".', 'free');
		expect(tokenize(lines).map((t) => t.text)).toEqual(['05', 'X', 'PIC', 'X', '.', 'VALUE', '*> kept', '.']);
	});
});

describe('tokenize', () => {
	it('splits periods from pictures', () => {
		expect(words('05 AMT PIC $$,$$9.99-. 05 Y PIC 9(3)V99.')).toEqual([
			'word:05', 'word:AMT', 'word:PIC', 'word:$$,$$9.99-', 'period:.',
			'word:05', 'word:Y', 'word:PIC', 'word:9(3)V99', 'period:.',
		]);
	});

	it('handles literals', () => {
		const t = tokenize([{ text: "VALUE 'IT''S'.", line: 3 }]);
		expect(t[1]).toEqual({ kind: 'literal', text: "IT'S", line: 3, quote: "'" });
		expect(t[2].kind).toBe('period');
		expect(tokenize([{ text: 'VALUE "A, B".', line: 1 }])[1]).toMatchObject({ text: 'A, B', quote: '"' });
	});

	it('keeps numeric words and drops separators', () => {
		expect(words('VALUE -12.5.')).toEqual(['word:VALUE', 'word:-12.5', 'period:.']);
		expect(words('A, B; C')).toEqual(['word:A', 'word:B', 'word:C']);
	});
});

describe('final review fixes (source)', () => {
	it('strips floating *> comments in fixed format, outside literals', () => {
		const block = [
			fixed('000100', ' ', "    05 FILLER PIC X(3) VALUE 'AB:'.  *> label"),
			fixed('000200', ' ', "    05 AMT PIC ZZ9.99. *> 'quoted'"),
			fixed('000300', ' ', "    05 K PIC X(2) VALUE '*>'."),
		].join('\n');
		const r = extractSource(block, 'fixed');
		expect(r.warnings).toEqual([]);
		expect(tokenize(r.lines).map((t) => t.text)).toEqual([
			'05', 'FILLER', 'PIC', 'X(3)', 'VALUE', 'AB:', '.',
			'05', 'AMT', 'PIC', 'ZZ9.99', '.',
			'05', 'K', 'PIC', 'X(2)', 'VALUE', '*>', '.',
		]);
	});

	it('strips *> after a continued literal closes', () => {
		const l1 = fixed('000100', ' ', "    05 F PIC X(70) VALUE 'AAAA");
		const l2 = fixed('000200', '-', "    'B*>B'. *> note");
		const toks = tokenize(extractSource(l1 + '\n' + l2, 'fixed').lines);
		expect(toks.map((t) => t.kind)).toEqual(['word', 'word', 'word', 'word', 'word', 'literal', 'period']);
		expect(toks[5]!.text.endsWith('B*>B')).toBe(true);
	});

	it('warns when a literal is not closed before column 72', () => {
		const open = fixed('000100', ' ', "    05 F PIC X(70) VALUE 'AAAA");
		const r = extractSource(open + '\n' + fixed('000200', ' ', '    05 G PIC X.'), 'fixed');
		expect(r.warnings).toEqual([{ message: 'Line 1: literal not closed before column 72', line: 1 }]);
		expect(extractSource(open, 'fixed').warnings).toEqual([
			{ message: 'Line 1: literal not closed before column 72', line: 1 },
		]);
		const cont = extractSource(open + '\n' + fixed('000200', '-', "    'BB'."), 'fixed');
		expect(cont.warnings).toEqual([]);
		const twice = extractSource(
			[open, fixed('000200', '*', 'comment'), fixed('000300', '-', "    'BB"), fixed('000400', ' ', '05 G PIC X.')].join('\n'),
			'fixed',
		);
		expect(twice.warnings).toEqual([{ message: 'Line 3: literal not closed before column 72', line: 3 }]);
	});
});

describe('long continuation chains', () => {
	it('joins 4,999 continuation lines in linear time', () => {
		const lines = ["       01  R PIC X(9999) VALUE 'START", ...Array(4998).fill("      -    'ABC")];
		const start = Date.now();
		const { lines: out } = extractSource(lines.join('\n'), 'fixed');
		expect(Date.now() - start).toBeLessThan(1000);
		expect(out).toHaveLength(1);
		expect(out[0]!.text.endsWith('ABC')).toBe(true);
	});
});
