import { describe, expect, it } from 'vitest';
import { layoutRecord, usageLength } from '../../src/preview/layout';
import { parseDataItems } from '../../src/preview/parse';
import { extractSource } from '../../src/preview/source';
import { tokenize } from '../../src/preview/tokenize';

const parse = (src: string) => parseDataItems(tokenize(extractSource(src, 'free').lines)).records;
const layout = (src: string) => layoutRecord(parse(src)[0]);
const triples = (src: string) => layout(src).fields.map((f) => [f.path, f.offset, f.length]);
const elem = (clauses: string) => parse(`01 R. 05 A ${clauses}.`)[0].children[0];

describe('layoutRecord', () => {
	it('lays out a detail line', () => {
		const l = layout(`01 DETAIL-LINE.
  05 FILLER PIC X VALUE SPACE.
  05 CUST-NAME PIC X(20).
  05 FILLER PIC X(2) VALUE SPACES.
  05 CUST-BAL PIC $$,$$$,$$9.99-.`);
		expect(l.length).toBe(37);
		expect(l.fields.map((f) => [f.path, f.offset, f.length])).toEqual([
			['FILLER', 0, 1],
			['CUST-NAME', 1, 20],
			['FILLER', 21, 2],
			['CUST-BAL', 23, 14],
		]);
	});

	it('repeats an elementary OCCURS item', () => {
		const l = layout('01 R. 05 AMT OCCURS 3 PIC 9(2).');
		expect(l.fields.map((f) => [f.path, f.offset])).toEqual([['AMT(1)', 0], ['AMT(2)', 2], ['AMT(3)', 4]]);
		expect(l.length).toBe(6);
	});

	it('repeats a group OCCURS', () => {
		expect(triples('01 R. 05 GRP OCCURS 2. 10 A PIC X. 10 B PIC 9.')).toEqual([
			['A(1)', 0, 1], ['B(1)', 1, 1], ['A(2)', 2, 1], ['B(2)', 3, 1],
		]);
	});

	it('nests indices outer first', () => {
		const l = layout('01 R. 05 O OCCURS 2. 10 I OCCURS 2 PIC X.');
		expect(l.fields.map((f) => f.path)).toEqual(['I(1,1)', 'I(1,2)', 'I(2,1)', 'I(2,2)']);
	});

	it('skips REDEFINES', () => {
		const l = layout('01 R. 05 A PIC X(4). 05 B REDEFINES A PIC 9(4). 05 C PIC X.');
		expect(l.fields.map((f) => f.path)).toEqual(['A', 'C']);
		expect(l.length).toBe(5);
	});

	it('emits a group with VALUE as one field', () => {
		const l = layout("01 R. 05 G VALUE 'ABC'. 10 G1 PIC X. 10 G2 PIC X(2).");
		expect(l.fields).toHaveLength(1);
		expect(l.fields[0].path).toBe('G');
		expect(l.fields[0].groupValue).toBe(true);
		expect(l.fields[0].length).toBe(3);
	});

	it('emits an elementary 01 as one field', () => {
		expect(triples('01 X PIC X(5).')).toEqual([['X', 0, 5]]);
	});

	it('keeps an item without a size as length 0', () => {
		expect(triples('01 R. 05 A PIC Q. 05 B PIC X.').map((t) => t[2])).toEqual([0, 1]);
	});
});

describe('usageLength', () => {
	it('sizes usages', () => {
		expect(usageLength(elem('PIC S9(7)V99 COMP-3'))).toBe(5);
		expect(usageLength(elem('PIC S9(4) COMP'))).toBe(2);
		expect(usageLength(elem('PIC 9(9) BINARY'))).toBe(4);
		expect(usageLength(elem('PIC S9(18) COMP-5'))).toBe(8);
		expect(usageLength(elem('COMP-1'))).toBe(4);
		expect(usageLength(elem('COMP-2'))).toBe(8);
		expect(usageLength(elem('POINTER'))).toBe(4);
		expect(usageLength(elem('PIC S9(3) SIGN TRAILING SEPARATE'))).toBe(4);
	});
});
