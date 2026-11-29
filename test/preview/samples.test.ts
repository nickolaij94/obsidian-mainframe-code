import { describe, expect, it } from 'vitest';
import { extractSource } from '../../src/preview/source';
import { tokenize } from '../../src/preview/tokenize';
import { parseDataItems } from '../../src/preview/parse';
import { layoutRecord } from '../../src/preview/layout';
import { fieldVariants, generatedRowCount, parseSampleBlock, renderLine } from '../../src/preview/samples';

const layout = (src: string) =>
	layoutRecord(parseDataItems(tokenize(extractSource(src, 'free').lines)).records[0]!);

const detail = () =>
	layout(`01 DETAIL-LINE.
  05 FILLER PIC X VALUE SPACE.
  05 CUST-NAME PIC X(20).
  05 FILLER PIC X(2) VALUE SPACES.
  05 CUST-BAL PIC $$,$$$,$$9.99-.`);

describe('generated lines', () => {
	it('renders the three variants', () => {
		const l = detail();
		expect(generatedRowCount(l)).toBe(3);
		expect(renderLine(l, 0).text).toBe(' ' + 'X'.repeat(20) + '  ' + '$9,999,999.99 ');
		expect(renderLine(l, 1).text.endsWith('        $1.00 ')).toBe(true);
		expect(renderLine(l, 2).text.endsWith('$9,999,999.99-')).toBe(true);
		expect(renderLine(l, 0).warnings).toEqual([]);
	});

	it('renders VALUE headings', () => {
		const l = layout(`01 H1.
  05 FILLER PIC X(5) VALUE 'TITLE'.
  05 FILLER PIC X(3) VALUE SPACES.`);
		expect(generatedRowCount(l)).toBe(1);
		expect(renderLine(l, 0).text).toBe('TITLE   ');
	});

	it('shows non-display usage as #', () => {
		const l = layout(`01 R.
  05 A PIC S9(5) COMP-3.`);
		const r = renderLine(l, 0);
		expect(r.text).toBe('###');
		expect(r.warnings.map((w) => w.message)).toEqual(['R: A is USAGE COMP-3, shown as #']);
	});

	it('renders figurative values and warns for HIGH-VALUES', () => {
		const l = layout(`01 R.
  05 A PIC X(3) VALUE HIGH-VALUES.
  05 B PIC 9(2) VALUE ZEROS.
  05 C PIC X(2) VALUE ZEROS.
  05 D PIC X(2) VALUE QUOTES.
  05 E PIC X(5) VALUE ALL 'AB'.`);
		const r = renderLine(l, 0);
		expect(r.text).toBe('···' + '00' + '00' + '""' + 'ABABA');
		expect(r.warnings.map((w) => w.message)).toEqual(['R: A VALUE HIGH-VALUES shown as ·']);
	});

	it('uses the smallest value for fraction-only pictures', () => {
		const l = layout(`01 R.
  05 A PIC .99-.`);
		expect(fieldVariants(l.fields[0]!)).toEqual(['.99 ', '.01 ', '.99-']);
	});

	it('warns when a field has no usable picture', () => {
		const l = layout(`01 R.
  05 A.
  05 B PIC X.`);
		const r = renderLine(l, 0);
		expect(r.text).toHaveLength(l.length);
		expect(r.warnings.map((w) => w.message)).toEqual(['R: A has no usable PICTURE']);
	});
});

describe('user values', () => {
	it('moves values into fields', () => {
		const l = detail();
		const r = renderLine(l, 0, new Map([['CUST-NAME', 'ACME SUPPLY CO'], ['CUST-BAL', '-1234.5']]));
		expect(r.text).toBe(' ' + 'ACME SUPPLY CO'.padEnd(20) + '  ' + '    $1,234.50-');
		expect(r.warnings).toEqual([]);
	});

	it('warns on truncation, unknown fields and bad numbers', () => {
		const l = detail();
		const t = renderLine(l, 0, new Map([['CUST-BAL', '12345678.9']]));
		expect(t.warnings).toHaveLength(1);
		expect(t.warnings[0]!.message.startsWith('DETAIL-LINE: CUST-BAL value 12345678.9 loses digits')).toBe(true);
		expect(renderLine(l, 0, new Map([['NOPE', '1']])).warnings.map((w) => w.message)).toEqual([
			'DETAIL-LINE: no field NOPE',
		]);
		const n = renderLine(l, 0, new Map([['CUST-BAL', 'abc']]));
		expect(n.warnings[0]!.message).toContain('is not a number');
		expect(n.text).toHaveLength(l.length);
		const long = renderLine(l, 0, new Map([['CUST-NAME', 'X'.repeat(25)]]));
		expect(long.warnings[0]!.message).toBe(
			'DETAIL-LINE: CUST-NAME value ' + 'X'.repeat(25) + ' is too long for PIC X(20)',
		);
	});

	it('ignores values inside a group with VALUE', () => {
		const l = layout(`01 R.
  05 G VALUE 'ABCD'.
    10 X1 PIC XX.
    10 X2 PIC XX.`);
		expect(renderLine(l, 0).text).toBe('ABCD');
		const r = renderLine(l, 0, new Map([['X1', 'ZZ']]));
		expect(r.text).toBe('ABCD');
		expect(r.warnings.map((w) => w.message)).toEqual(['R: X1 is inside group VALUE G, value ignored']);
	});
});

describe('sample value edge cases', () => {
	it('fills OCCURS fields from parsed sample rows', () => {
		const l = layout(`01 R.
  05 G OCCURS 2.
    10 T OCCURS 3 PIC 9.
  05 N PIC X OCCURS 2.`);
		const { rows, warnings } = parseSampleBlock('R: t (1, 2) = 5, T( 2,3 ) = 7, N(2) = Z, N (1)=Y');
		expect(warnings).toEqual([]);
		expect([...rows[0]!.values.keys()]).toEqual(['T(1,2)', 'T(2,3)', 'N(2)', 'N(1)']);
		const r = renderLine(l, 0, rows[0]!.values);
		expect(r.warnings).toEqual([]);
		expect(r.text).toBe('959997YZ');
	});

	it('warns when a negative value loses its sign', () => {
		const l = layout(`01 R.
  05 U PIC 9(3).
  05 S PIC S9(3).`);
		const r = renderLine(l, 0, new Map([['U', '-12'], ['S', '-12']]));
		expect(r.text).toBe('012' + '01K');
		expect(r.warnings.map((w) => w.message)).toEqual(['R: U value -12 is negative, sign dropped (PIC 9(3))']);
		expect(renderLine(l, 0, new Map([['U', '-0']])).warnings).toEqual([]);
	});

	it('names the group when a value is too long for a group VALUE field', () => {
		const l = layout(`01 R.
  05 G VALUE 'ABCD'.
    10 X1 PIC XX.
    10 X2 PIC XX.`);
		const r = renderLine(l, 0, new Map([['G', 'ABCDEF']]));
		expect(r.text).toBe('ABCD');
		expect(r.warnings.map((w) => w.message)).toEqual(['R: G value ABCDEF is too long for group G (4 bytes)']);
	});

	it('parses subscripted keys', () => {
		const r = parseSampleBlock('R: NAME(1) = a, NAME(1,2) = b, NAME ( 1 , 2 ) = c');
		expect(r.warnings).toEqual([]);
		expect([...r.rows[0]!.values.keys()]).toEqual(['NAME(1)', 'NAME(1,2)']);
	});
});

describe('parseSampleBlock', () => {
	it('parses rows', () => {
		const r = parseSampleBlock(
			'HEADING-1\nDETAIL-LINE: CUST-NAME = ACME SUPPLY CO, CUST-BAL = -1234.5\n\nDETAIL-LINE: CUST-NAME = "SMITH, JONES", NOTE = "A: B = C"',
		);
		expect(r.warnings).toEqual([]);
		expect(r.rows).toHaveLength(3);
		expect(r.rows.map((x) => x.line)).toEqual([1, 2, 4]);
		expect(r.rows[0]!.values.size).toBe(0);
		expect(r.rows[1]!.values.get('CUST-BAL')).toBe('-1234.5');
		expect(r.rows[2]!.values.get('CUST-NAME')).toBe('SMITH, JONES');
		expect(r.rows[2]!.values.get('NOTE')).toBe('A: B = C');
	});

	it('warns on syntax errors', () => {
		for (const bad of ['DETAIL LINE: X = 1', 'R: X']) {
			const r = parseSampleBlock(bad);
			expect(r.rows).toEqual([]);
			expect(r.warnings.map((w) => w.message)).toEqual(['Line 1: expected RECORD or RECORD: FIELD = value']);
		}
	});
});

describe('final review fixes (samples)', () => {
	it('initialises VALUE regardless of JUSTIFIED and BLANK WHEN ZERO', () => {
		const l = layout(`01 R.
  05 FILLER PIC X(10) JUSTIFIED RIGHT VALUE 'TOTAL'.
  05 N PIC 9(3) BLANK WHEN ZERO VALUE ZERO.
  05 M PIC ZZ9 BLANK WHEN ZERO VALUE 0.`);
		expect(renderLine(l, 0).text).toBe('TOTAL     ' + '000' + '  0');
	});

	it('still applies JUSTIFIED and BLANK WHEN ZERO to sample values', () => {
		const l = layout(`01 R.
  05 J PIC X(10) JUSTIFIED RIGHT VALUE 'TOTAL'.
  05 N PIC 9(3) BLANK WHEN ZERO VALUE 5.`);
		expect(renderLine(l, 0, new Map([['J', 'AB'], ['N', '0']])).text).toBe('        AB' + '   ');
	});
});
