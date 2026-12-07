import { describe, expect, it } from 'vitest';
import { parseProgram, splitStatements, type CardLine } from '../../src/sort/control';
import { bytesOf, display, fromEbcdic, toEbcdic } from '../../src/sort/ebcdic';
import { encodeNumber, numberOf } from '../../src/sort/fields';
import { parseOperands } from '../../src/sort/operands';
import { runProgram } from '../../src/sort/run';

const cards = (text: string): CardLine[] => text.split('\n').map((t, i) => ({ text: t, line: i + 1 }));

/** Run control statements over records; returns the SORTOUT records with trailing blanks trimmed. */
function sort(control: string, records: string[], lrecl?: number) {
	const program = parseProgram(cards(control));
	const result = runProgram({ program, records, lrecl: lrecl ?? Math.max(...records.map((r) => r.length)), sortout: false });
	const out = (name = 'SORTOUT') => result.outputs.find((o) => o.name === name)?.records.map((r) => r.trimEnd());
	return { program, result, out };
}

describe('EBCDIC', () => {
	it('maps code page 037', () => {
		expect(toEbcdic('A')).toBe(0xc1);
		expect(toEbcdic('a')).toBe(0x81);
		expect(toEbcdic('0')).toBe(0xf0);
		expect(toEbcdic(' ')).toBe(0x40);
		expect(toEbcdic('{')).toBe(0xc0);
		expect(toEbcdic('}')).toBe(0xd0);
		expect(toEbcdic('é')).toBe(-1);
		expect(fromEbcdic(0xd1)).toBe('J');
		expect(display(fromEbcdic(0x00) + 'A')).toBe('·A');
	});

	it('orders blank < lowercase < uppercase < digits', () => {
		const order = [' ', 'a', 'z', 'A', 'Z', '0', '9'].map(toEbcdic);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
	});
});

describe('numeric formats', () => {
	it('reads zoned decimal with overpunched signs', () => {
		expect(numberOf('00123', 'ZD').value).toBe(123n);
		expect(numberOf('0012L', 'ZD').value).toBe(-123n);
		expect(numberOf('0012C', 'ZD').value).toBe(123n);
		expect(numberOf('0001}', 'ZD').value).toBe(-10n);
		// Only the digit half of each byte counts: a typed minus is a 0 digit.
		expect(numberOf('-12', 'ZD').value).toBe(12n);
	});

	it('reads signed and free-form numbers', () => {
		expect(numberOf('  -42', 'FS').value).toBe(-42n);
		expect(numberOf('$1,234.50', 'UFF').value).toBe(123450n);
		expect(numberOf('(1,234)', 'SFF').value).toBe(-1234n);
		expect(numberOf('1 2', 'FS').invalid).toBeTruthy();
	});

	it('round-trips packed and binary through EBCDIC bytes', () => {
		const pd = encodeNumber(-1234n, 'PD', 3)!;
		expect(bytesOf(pd)).toEqual([0x01, 0x23, 0x4d]);
		expect(numberOf(pd, 'PD').value).toBe(-1234n);
		const fi = encodeNumber(-2n, 'FI', 2)!;
		expect(bytesOf(fi)).toEqual([0xff, 0xfe]);
		expect(numberOf(fi, 'FI').value).toBe(-2n);
		expect(encodeNumber(1000n, 'ZD', 3)).toBeNull();
	});

	it('writes zoned sums the way ZDPRINT says', () => {
		expect(encodeNumber(123n, 'ZD', 5)).toBe('00123');
		expect(encodeNumber(123n, 'ZD', 5, false)).toBe('0012C');
		expect(encodeNumber(-123n, 'ZD', 5)).toBe('0012L');
	});
});

describe('operands', () => {
	it('parses lists, keywords, constants and column positions', () => {
		expect(parseOperands("FIELDS=(1,5,CH,A),EQUALS")).toEqual([
			{
				t: 'kv',
				key: 'FIELDS',
				value: {
					t: 'list',
					items: [
						{ t: 'num', v: 1, text: '1' },
						{ t: 'num', v: 5, text: '5' },
						{ t: 'word', v: 'CH' },
						{ t: 'word', v: 'A' },
					],
				},
			},
			{ t: 'word', v: 'EQUALS' },
		]);
		const build = parseOperands("BUILD=(10:C'IT''S',3C'*',5X,1,4)")[0] as { value: { items: unknown[] } };
		expect(build.value.items).toEqual([
			{ t: 'col', v: 10 },
			{ t: 'str', fmt: 'C', text: "IT'S", repeat: 1 },
			{ t: 'str', fmt: 'C', text: '*', repeat: 3 },
			{ t: 'word', v: '5X' },
			{ t: 'num', v: 1, text: '1' },
			{ t: 'num', v: 4, text: '4' },
		]);
	});

	it('keeps edit patterns whole', () => {
		const n = parseOperands('BUILD=(1,5,ZD,EDIT=(II,IIT.TT))')[0] as { value: { items: unknown[] } };
		expect(n.value.items[3]).toEqual({ t: 'kv', key: 'EDIT', value: { t: 'str', fmt: '', text: 'II,IIT.TT', repeat: 1 } });
	});

	it('rejects broken operands', () => {
		expect(() => parseOperands('FIELDS=(1,5,CH,A')).toThrow('missing )');
		expect(() => parseOperands("COND=(1,1,CH,EQ,C'A)")).toThrow('quote not closed');
	});
});

describe('control statements', () => {
	it('splits card images: labels, comments, continuation, columns 72-80', () => {
		const errors = [];
		const st = splitStatements(
			cards(
				[
					'* a comment',
					'  SORT FIELDS=(1,5,CH,A)    keys first',
					'LBL INCLUDE COND=(1,1,CH,EQ,C\'A\',OR,',
					'               1,1,CH,EQ,C\'B\')',
					'  OPTION EQUALS'.padEnd(72) + '00000010',
					'  END',
					'  SUM FIELDS=NONE',
				].join('\n'),
			),
			errors,
		);
		expect(errors).toEqual([]);
		expect(st.map((s) => [s.op, s.operands, s.line])).toEqual([
			['SORT', 'FIELDS=(1,5,CH,A)', 2],
			['INCLUDE', "COND=(1,1,CH,EQ,C'A',OR,1,1,CH,EQ,C'B')", 3],
			['OPTION', 'EQUALS', 5],
		]);
	});

	it('warns when a statement starts in column 1', () => {
		const p = parseProgram(cards('SORT FIELDS=(1,5,CH,A)'));
		expect(p.errors[0]!.message).toMatch(/column 1/);
	});

	it('reads keys with FORMAT=, COPY and errors', () => {
		expect(parseProgram(cards(' SORT FIELDS=(1,5,A,10,2,D),FORMAT=CH')).keys).toEqual([
			{ pos: 1, len: 5, fmt: 'CH', order: 'A' },
			{ pos: 10, len: 2, fmt: 'CH', order: 'D' },
		]);
		expect(parseProgram(cards(' SORT FIELDS=COPY')).mode).toBe('copy');
		expect(parseProgram(cards(' OPTION COPY')).mode).toBe('copy');
		expect(parseProgram(cards(' SORT FIELDS=(1,5,A)')).errors[0]!.message).toMatch(/no format/);
		expect(parseProgram(cards(' SORT FIELDS=(1,40,ZD,A)')).errors[0]!.message).toMatch(/at most 31/);
		expect(parseProgram(cards(' INCLUDE COND=(1,1,CH,EQ,C\'A\')')).errors[0]!.message).toMatch(/no SORT/);
		expect(parseProgram(cards(' SORT FIELDS=(1,1,CH,A)\n SORT FIELDS=(1,1,CH,A)')).errors[0]!.message).toMatch(/only one/);
	});

	it('keeps unsupported statements apart from errors', () => {
		const p = parseProgram(cards(' SORT FIELDS=COPY\n INREC IFTHEN=(WHEN=INIT,BUILD=(1,5))\n JOINKEYS F1=IN1,FIELDS=(1,5,A)'));
		expect(p.errors).toEqual([]);
		expect(p.unsupported.map((w) => w.message)).toEqual([
			'INREC IFTHEN= is not supported by the preview',
			'JOINKEYS is not supported by the preview',
		]);
	});
});

const PEOPLE = ['SMITH     00120Y', 'adams     00050Y', 'JONES     0012}N', 'BROWN     00300Y', '12345     00001Y'];

describe('running', () => {
	it('sorts character keys in EBCDIC order', () => {
		expect(sort(' SORT FIELDS=(1,10,CH,A)', PEOPLE).out()).toEqual([
			'adams     00050Y',
			'BROWN     00300Y',
			'JONES     0012}N',
			'SMITH     00120Y',
			'12345     00001Y',
		]);
	});

	it('sorts zoned decimal keys by value, descending', () => {
		expect(sort(' SORT FIELDS=(11,5,ZD,D)', PEOPLE).out()!.map((r) => r.slice(0, 5))).toEqual([
			'BROWN',
			'SMITH',
			'adams',
			'12345',
			'JONES',
		]);
	});

	it('filters with INCLUDE and OMIT, AND before OR', () => {
		const inc = sort(" INCLUDE COND=(16,1,CH,EQ,C'N',OR,11,5,ZD,GT,100,AND,1,1,CH,EQ,C'S')\n SORT FIELDS=COPY", PEOPLE);
		expect(inc.out()!.map((r) => r.slice(0, 5))).toEqual(['SMITH', 'JONES']);
		expect(inc.result.status).toEqual(['kept', 'omitted', 'kept', 'omitted', 'omitted']);
		const omit = sort(" OMIT COND=(1,10,SS,EQ,C'ON')\n SORT FIELDS=COPY", PEOPLE);
		expect(omit.out()!.map((r) => r.slice(0, 5))).toEqual(['SMITH', 'adams', 'BROWN', '12345']);
	});

	it('pads character constants with blanks and compares fields', () => {
		expect(sort(" INCLUDE COND=(1,10,CH,EQ,C'BROWN')\n SORT FIELDS=COPY", PEOPLE).out()).toEqual(['BROWN     00300Y']);
		expect(sort(' INCLUDE COND=(1,1,CH,EQ,2,1,CH)\n SORT FIELDS=COPY', ['AAB', 'ABB']).out()).toEqual(['AAB']);
	});

	it('applies SKIPREC and STOPAFT around INCLUDE', () => {
		const r = sort(" OPTION COPY,SKIPREC=1,STOPAFT=2\n INCLUDE COND=(16,1,CH,EQ,C'Y')", PEOPLE);
		expect(r.result.status).toEqual(['skipped', 'kept', 'omitted', 'kept', 'stopped']);
		expect(r.out()!.map((x) => x.slice(0, 5))).toEqual(['adams', 'BROWN']);
	});

	it('removes duplicates with SUM FIELDS=NONE and totals with SUM', () => {
		const recs = ['A 005', 'B 001', 'A 010', 'A 00J'];
		expect(sort(' SORT FIELDS=(1,1,CH,A)\n SUM FIELDS=NONE', recs).out()).toEqual(['A 005', 'B 001']);
		expect(sort(' SORT FIELDS=(1,1,CH,A)\n SUM FIELDS=(3,3,ZD)', recs).out()).toEqual(['A 014', 'B 001']);
		expect(sort(' SORT FIELDS=(1,1,CH,A)\n SUM FIELDS=(3,3,ZD)\n OPTION NZDPRINT', recs).out()).toEqual(['A 01D', 'B 001']);
	});

	it('leaves records unsummed when a total overflows', () => {
		const r = sort(' SORT FIELDS=(1,1,CH,A)\n SUM FIELDS=(3,2,ZD)', ['A 60', 'A 50', 'A 01']);
		expect(r.out()).toEqual(['A 60', 'A 51']);
		expect(r.result.warnings[0]!.message).toMatch(/overflows/);
	});

	it('notes equal keys without EQUALS', () => {
		expect(sort(' SORT FIELDS=(1,1,CH,A)', ['A1', 'A2']).result.notes[0]!.message).toMatch(/EQUALS/);
		expect(sort(' SORT FIELDS=(1,1,CH,A),EQUALS', ['A1', 'A2']).result.notes).toEqual([]);
	});

	it('sorts on the INREC layout', () => {
		const r = sort(' INREC BUILD=(11,5,1,10)\n SORT FIELDS=(1,5,ZD,A)', PEOPLE);
		expect(r.result.inrec!.length).toBe(15);
		expect(r.out()![0]).toBe('0012}JONES');
	});

	it('builds output records: columns, constants, edits, sequence numbers, case', () => {
		const r = sort(
			" SORT FIELDS=(1,10,CH,A)\n OUTREC BUILD=(SEQNUM,3,ZD,C' ',1,10,TRAN=LTOU,\n               25:11,5,ZD,EDIT=(II,IIT.TT),2X,C'|')",
			PEOPLE.slice(0, 3),
		);
		expect(r.result.errors).toEqual([]);
		// Column 25 holds the edit; without SIGNS= a negative amount shows no sign.
		expect(r.out()).toEqual([
			'001 ADAMS                    0.50  |',
			'002 JONES                    1.20  |',
			'003 SMITH                    1.20  |',
		]);
		expect(r.out()![0]!.indexOf('0.50')).toBe(29);
		expect(r.result.lengths.outrec).toBe(36);
	});

	it('edits with M11 and LENGTH', () => {
		expect(sort(' OPTION COPY\n OUTREC BUILD=(1,3,ZD,M11)', ['007']).out()).toEqual(['007']);
		expect(sort(' OPTION COPY\n OUTREC BUILD=(1,3,ZD,EDIT=(IIT),LENGTH=5)', ['007']).out()).toEqual(['    7']);
	});

	it('overlays fields in place', () => {
		expect(sort(" OPTION COPY\n INREC OVERLAY=(3:C'XY',8:1,2)", ['ABCDEF']).out()).toEqual(['ABXYEF ABCD'.slice(0, 6) + ' AB']);
	});

	it('checks positions against the record length at each stage', () => {
		const r = sort(' INREC BUILD=(1,5)\n SORT FIELDS=(1,10,CH,A)', PEOPLE);
		expect(r.result.errors.map((e) => e.message)).toEqual([
			'SORT (after INREC) field 1,10,CH ends at column 10, past the 5-byte record',
		]);
		expect(r.result.outputs).toEqual([]);
		expect(sort(' OPTION COPY\n OUTREC BUILD=(10:1,2,5:C\'X\')', ['AB']).result.errors[0]!.message).toMatch(/already 11 bytes/);
	});

	it('writes OUTFIL files, SAVE and report headers with carriage control', () => {
		const r = sort(
			[
				' SORT FIELDS=(1,10,CH,A)',
				" OUTFIL FNAMES=GOOD,INCLUDE=(16,1,CH,EQ,C'Y'),BUILD=(1,10)",
				' OUTFIL FNAMES=REST,SAVE',
				" OUTFIL FNAMES=RPT,HEADER1=('NAMES',/,'-----'),",
				"   TRAILER1=('COUNT ',COUNT=(M11,LENGTH=3)),BUILD=(1,5)",
			].join('\n'),
			PEOPLE,
		);
		expect(r.result.errors).toEqual([]);
		expect(r.out('GOOD')).toEqual(['adams', 'BROWN', 'SMITH', '12345']);
		// RPT takes every record, so SAVE gets none.
		expect(r.out('REST')).toEqual([]);
		const save = sort(" OPTION COPY\n OUTFIL FNAMES=GOOD,INCLUDE=(16,1,CH,EQ,C'Y')\n OUTFIL FNAMES=REST,SAVE", PEOPLE);
		expect(save.out('REST')).toEqual(['JONES     0012}N']);
		expect(r.out('RPT')).toEqual(['1NAMES', ' -----', ' adams', ' BROWN', ' JONES', ' SMITH', ' 12345', ' COUNT 005']);
		expect(r.out('SORTOUT')).toBeUndefined();
	});

	it('drops carriage control with REMOVECC and splits with SPLIT', () => {
		const rpt = sort(" OPTION COPY\n OUTFIL REMOVECC,HEADER1=('H'),TRAILER1=(COUNT)", ['A', 'B']);
		expect(rpt.out()).toEqual(['H', 'A', 'B', '       2']);
		const split = sort(' OPTION COPY\n OUTFIL FNAMES=(ONE,TWO),SPLIT', ['A', 'B', 'C']);
		expect(split.out('ONE')).toEqual(['A', 'C']);
		expect(split.out('TWO')).toEqual(['B']);
	});

	it('warns that MERGE input must be in order', () => {
		const r = sort(' MERGE FIELDS=(1,1,CH,A)', ['B', 'A']);
		expect(r.out()).toEqual(['A', 'B']);
		expect(r.result.warnings[0]!.message).toMatch(/MERGE key order/);
	});
});

describe('card columns', () => {
	it('notes text past column 71', () => {
		const p = parseProgram(cards(` SORT FIELDS=(1,5,CH,A)`.padEnd(71) + 'X'));
		expect(p.notes[0]!.message).toMatch(/columns 1-71/);
		expect(parseProgram(cards(` SORT FIELDS=(1,5,CH,A)`.padEnd(72) + '00000100')).notes).toEqual([]);
	});
});

describe('hints', () => {
	it('warns when an edit drops a minus sign', () => {
		const r = sort(' OPTION COPY\n OUTREC BUILD=(1,3,ZD,EDIT=(IIT))', ['01L']);
		expect(r.out()).toEqual([' 13']);
		expect(r.result.warnings[0]!.message).toMatch(/drops the minus sign/);
	});

	it('explains the carriage-control column of OUTFIL reports', () => {
		expect(sort(" OPTION COPY\n OUTFIL HEADER1=('H')", ['A']).result.notes[0]!.message).toMatch(/carriage-control/);
	});

	it('does not note equal keys when SUM adds up the only difference', () => {
		expect(sort(' SORT FIELDS=(1,1,CH,A)\n SUM FIELDS=(3,1,ZD)', ['A 1', 'A 2']).result.notes).toEqual([]);
		expect(sort(' SORT FIELDS=(1,1,CH,A)\n SUM FIELDS=NONE', ['A 1', 'A 2']).result.notes[0]!.message).toMatch(/keep a different one/);
	});
});
