import { describe, expect, it } from 'vitest';
import { parseDataItems } from '../../src/preview/parse';
import { extractSource } from '../../src/preview/source';
import { tokenize } from '../../src/preview/tokenize';

const parse = (src: string) => parseDataItems(tokenize(extractSource(src, 'free').lines));
const names = (items: { name: string }[]) => items.map((i) => i.name);

describe('parseDataItems', () => {
	it('parses a report detail line', () => {
		const { records, warnings } = parse(`01 DETAIL-LINE.
  05 FILLER PIC X VALUE SPACE.
  05 CUST-NAME PIC X(20).
  05 FILLER PIC X(2) VALUE SPACES.
  05 CUST-BAL PIC $$,$$$,$$9.99-.`);
		expect(warnings).toEqual([]);
		expect(records).toHaveLength(1);
		expect(records[0].name).toBe('DETAIL-LINE');
		expect(names(records[0].children)).toEqual(['FILLER', 'CUST-NAME', 'FILLER', 'CUST-BAL']);
		expect(records[0].children[0].value).toEqual({ kind: 'figurative', name: 'SPACES' });
		expect(records[0].children[3].picture?.source).toBe('$$,$$$,$$9.99-');
	});

	it('nests by level', () => {
		const { records } = parse('01 R. 05 A. 10 A1 PIC X. 05 B PIC X.');
		expect(names(records[0].children)).toEqual(['A', 'B']);
		expect(names(records[0].children[0].children)).toEqual(['A1']);
	});

	it('is case-insensitive', () => {
		const { records, warnings } = parse('01 r. 05 cust-name pic x(20) value spaces.');
		expect(warnings).toEqual([]);
		expect(records[0].name).toBe('R');
		expect(records[0].children[0].name).toBe('CUST-NAME');
		expect(records[0].children[0].picture?.length).toBe(20);
		expect(records[0].children[0].value).toEqual({ kind: 'figurative', name: 'SPACES' });
	});

	const one = (clauses: string) => parse(`01 R. 05 A ${clauses}.`).records[0].children[0];

	it('parses clauses', () => {
		expect(one('PICTURE IS X(3)').picture?.length).toBe(3);
		expect(one('PIC 9(3) USAGE IS COMP-3').usage).toBe('comp-3');
		expect(one('PIC 9(3) PACKED-DECIMAL').usage).toBe('comp-3');
		expect(one('PIC 9(3) BINARY').usage).toBe('comp');
		expect(one('PIC 9(3) COMPUTATIONAL-4').usage).toBe('comp');
		expect(one('PIC X VALUE IS \'A\'').value).toEqual({ kind: 'literal', text: 'A' });
		expect(one('PIC X VALUES ARE \'A\'').value).toEqual({ kind: 'literal', text: 'A' });
		expect(one("PIC X(3) VALUE ALL '*'").value).toEqual({ kind: 'all', text: '*' });
		expect(one('PIC S99V9 VALUE -12.5').value).toEqual({ kind: 'number', text: '-12.5' });
		expect(one('PIC 9 VALUE ZEROES').value).toEqual({ kind: 'figurative', name: 'ZEROS' });
		expect(one('PIC 9 BLANK WHEN ZERO').blankWhenZero).toBe(true);
		expect(one('PIC 9 BLANK ZERO').blankWhenZero).toBe(true);
		expect(one('PIC X JUST RIGHT').justified).toBe(true);
		expect(one('PIC S9 SIGN IS TRAILING SEPARATE CHARACTER').signSeparate).toBe('trailing');
		expect(one('PIC S9 SIGN LEADING').signSeparate).toBeUndefined();
		expect(one('PIC X OCCURS 3 TIMES').occurs).toBe(3);
		expect(one('PIC X REDEFINES B').redefines).toBe('B');
		expect(one('PIC X SYNC GLOBAL').picture?.length).toBe(1);
	});

	it('names an item without a name FILLER and keeps elementary records', () => {
		const { records } = parse('01 R. 05 PIC X(3).');
		expect(records[0].children[0].name).toBe('FILLER');
		const rec = parse('01 ONE PIC X(5).').records[0];
		expect(rec.picture?.length).toBe(5);
		expect(rec.children).toEqual([]);
	});

	it('inherits usage from the nearest group', () => {
		const { records } = parse('01 R USAGE COMP-3. 05 G. 10 A PIC 9. 10 B PIC 9 USAGE DISPLAY. 05 C PIC 9.');
		const r = records[0];
		expect(r.children[0].children[0].usage).toBe('comp-3');
		expect(r.children[0].children[1].usage).toBe('display');
		expect(r.children[1].usage).toBe('comp-3');
	});

	it('handles OCCURS TO and DEPENDING ON', () => {
		const { records, warnings } = parse('01 R. 05 T PIC X OCCURS 1 TO 5 TIMES DEPENDING ON N.');
		expect(records[0].children[0].occurs).toBe(5);
		expect(warnings.map((w) => w.message)).toEqual(['T: OCCURS DEPENDING ON uses the maximum (5)']);
	});

	it('skips 66 and 88 entries silently', () => {
		const { records, warnings } = parse("01 R. 05 A PIC X. 88 VALID VALUE 'Y'. 66 X RENAMES A.");
		expect(warnings).toEqual([]);
		expect(names(records)).toEqual(['R']);
		expect(names(records[0].children)).toEqual(['A']);
	});

	it('warns on COPY', () => {
		const { records, warnings } = parse('COPY RPTLINES.\n01 R PIC X.');
		expect(warnings.map((w) => w.message)).toEqual(['COPY RPTLINES not expanded']);
		expect(names(records)).toEqual(['R']);
	});

	it('warns on unsupported clauses and stops the entry', () => {
		const { records, warnings } = parse('01 R. 05 X PIC X(3) FOO VALUE ' + "'A'" + '.');
		expect(warnings).toHaveLength(1);
		expect(warnings[0].message).toContain('unsupported clause FOO');
		expect(records[0].children[0].value).toBeUndefined();
	});

	it('warns on hex VALUE literals', () => {
		const { warnings } = parse("01 R PIC X VALUE X'C1'.");
		expect(warnings.map((w) => w.message)).toEqual(['R: unsupported VALUE']);
	});

	it('warns on an invalid picture and keeps the item', () => {
		const { records, warnings } = parse('01 R. 05 A PIC Q(3). 05 B PIC X.');
		expect(warnings).toHaveLength(1);
		expect(warnings[0].message).toMatch(/^A: invalid PICTURE Q\(3\) \(.+\)$/);
		expect(names(records[0].children)).toEqual(['A', 'B']);
		expect(records[0].children[0].picture).toBeUndefined();
	});

	it('skips EXEC blocks', () => {
		const { records, warnings } = parse('EXEC SQL INCLUDE X END-EXEC.\n01 R PIC X.');
		expect(warnings).toEqual([]);
		expect(names(records)).toEqual(['R']);
	});

	it('tracks sections and stops at the procedure division', () => {
		const { records } = parse(
			`DATA DIVISION. FILE SECTION. FD PRTFILE RECORDING MODE F. 01 PRT-REC PIC X(133).
WORKING-STORAGE SECTION. 01 H1. 05 FILLER PIC X(5) VALUE 'TITLE'.
LINKAGE SECTION. 01 LK PIC X.
PROCEDURE DIVISION. MOVE 1 TO X.`,
		);
		expect(records.map((r) => [r.name, r.section])).toEqual([
			['PRT-REC', 'file'],
			['H1', 'working-storage'],
			['LK', 'linkage'],
		]);
	});

	it('uses section none without a DATA DIVISION header', () => {
		expect(parse('01 R PIC X.').records[0].section).toBe('none');
	});

	it('warns on orphan lower-level items and keeps them as records', () => {
		for (const prefix of ['', 'DATA DIVISION. WORKING-STORAGE SECTION. ']) {
			const { records, warnings } = parse(prefix + '05 X PIC X.');
			expect(names(records)).toEqual(['X']);
			expect(warnings.map((w) => w.message)).toEqual([
				'X: no enclosing 01 level; shown as its own record',
			]);
			const sub = parse(prefix + '01 A PIC X. 05 B PIC X.');
			expect(names(sub.records)).toEqual(['A', 'B']);
			expect(sub.records[0].children).toEqual([]);
			expect(sub.warnings.map((w) => w.message)).toEqual([
				'B: no enclosing 01 level; shown as its own record',
			]);
		}
	});

	it('warns when EXEC has no END-EXEC', () => {
		const { records, warnings } = parse(['01 R PIC X.', 'EXEC SQL', '01 Z PIC X.'].join('\n'));
		expect(names(records)).toEqual(['R']);
		expect(warnings).toEqual([{ message: 'EXEC without END-EXEC; rest of block skipped', line: 2 }]);
	});

	it('warns that SYNC is ignored only for non-display items', () => {
		expect(parse('01 R PIC 9(4) COMP SYNC.').warnings.map((w) => w.message)).toEqual([
			'R: SYNC ignored (no slack bytes added)',
		]);
		expect(parse('01 R PIC 9(4) SYNCHRONIZED COMP.').warnings).toHaveLength(1);
		expect(parse('01 R PIC X(4) SYNC.').warnings).toEqual([]);
	});

	it('consumes INDEXED BY and KEY clauses of OCCURS', () => {
		const a = parse('01 R. 05 T PIC X OCCURS 5 TIMES INDEXED BY IX.');
		expect(a.warnings).toEqual([]);
		expect(a.records[0].children[0].occurs).toBe(5);
		const b = parse('01 R. 05 T PIC X OCCURS 5 ASCENDING KEY IS K INDEXED BY IX IY VALUE "A".');
		expect(b.warnings).toEqual([]);
		expect(b.records[0].children[0].occurs).toBe(5);
		expect(b.records[0].children[0].value).toEqual({ kind: 'literal', text: 'A' });
	});

	it('names a literal COPY target', () => {
		expect(parse("COPY 'AB'.").warnings.map((w) => w.message)).toEqual(['COPY AB not expanded']);
	});
});

describe('final review fixes (parse)', () => {
	const fixedParse = (lines: string[]) =>
		parseDataItems(tokenize(extractSource(lines.map((l) => '000100 ' + l).join('\n'), 'fixed').lines));

	it('keeps the item after a fixed-format floating comment', () => {
		const { records, warnings } = fixedParse([
			'01  R.',
			"    05 FILLER PIC X(3) VALUE 'AB:'.  *> label",
			'    05 AMT PIC ZZ9.99.',
		]);
		expect(warnings).toEqual([]);
		expect(names(records[0].children)).toEqual(['FILLER', 'AMT']);
	});

	it('warns when an entry does not start with a level number', () => {
		const { records, warnings } = parse('01 R. 05 A PIC X. LABEL 05 B PIC X. 05 C PIC X.');
		expect(names(records[0].children)).toEqual(['A', 'C']);
		expect(warnings).toEqual([{ message: 'Line 1: expected a level number, found LABEL; entry skipped', line: 1 }]);
	});

	it('does not warn for headers, FD, COPY or non-data sections', () => {
		const src = [
			'DATA DIVISION.',
			'FILE SECTION.',
			'FD IN-FILE RECORDING MODE F.',
			'01 IN-REC PIC X(80).',
			'WORKING-STORAGE SECTION.',
			'01 R PIC X.',
			'REPORT SECTION.',
			'RD RPT.',
		].join('\n');
		expect(parse(src).warnings).toEqual([]);
	});

	it('warns that SIGN LEADING without SEPARATE is shown on the last digit', () => {
		expect(parse('01 R PIC S9(3) SIGN LEADING.').warnings.map((w) => w.message)).toEqual([
			'R: SIGN LEADING without SEPARATE not supported; sign shown on the last digit',
		]);
		expect(parse('01 R PIC S9(3) SIGN TRAILING.').warnings).toEqual([]);
		expect(parse('01 R PIC S9(3) SIGN IS LEADING SEPARATE CHARACTER.').warnings).toEqual([]);
	});
});

describe('compiler-directing statements (EJECT, SKIPn, TITLE)', () => {
	it('drops them with or without a period, keeping the next item', () => {
		const { records, warnings } = parse(`01 R.
  EJECT
  05 A PIC X.
  SKIP1
  05 B PIC X.
  SKIP2.
  05 C PIC X.
  skip3
  05 D PIC X.
  TITLE 'REPORT LAYOUTS'
  05 E PIC X.
  TITLE "MORE".
  05 F PIC X.
  EJECT.
  05 G PIC X.`);
		expect(warnings).toEqual([]);
		expect(names(records[0]!.children)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
	});

	it('drops them between records and before the DATA DIVISION', () => {
		const { records, warnings } = parse(`IDENTIFICATION DIVISION.
PROGRAM-ID. P.
EJECT
DATA DIVISION.
WORKING-STORAGE SECTION.
TITLE 'WS'
01 R1 PIC X.
SKIP3
01 R2 PIC X.`);
		expect(warnings).toEqual([]);
		expect(names(records)).toEqual(['R1', 'R2']);
	});

	it('leaves the words alone inside literals and longer names', () => {
		const { records } = parse(`01 R.
  05 TITLE-TEXT PIC X(5) VALUE 'EJECT'.
  05 SKIP1-FLAG PIC X.`);
		expect(names(records[0]!.children)).toEqual(['TITLE-TEXT', 'SKIP1-FLAG']);
		expect(records[0]!.children[0]!.value).toMatchObject({ text: 'EJECT' });
	});
});

describe('review fixes (listing control)', () => {
	it('keeps the words as data names when they are not alone on their line', () => {
		const { records, warnings } = parse(`01 R.
  05 SKIP1 PIC X.
  05 EJECT PIC X.
  05 TITLE PIC X.`);
		expect(warnings).toEqual([]);
		expect(names(records[0]!.children)).toEqual(['SKIP1', 'EJECT', 'TITLE']);
	});

	it('drops one standing alone in the middle of an entry', () => {
		const { records, warnings } = parse(`01 R.
  05 A
  EJECT
  PIC X.`);
		expect(warnings).toEqual([]);
		expect(records[0]!.children[0]).toMatchObject({ name: 'A', picture: { source: 'X' } });
	});

	it('works in fixed format', () => {
		const src = ['       01  R.', '           EJECT', '           05  A  PIC X.', "           TITLE 'T'", '           05  B  PIC X.'];
		const { records, warnings } = parseDataItems(tokenize(extractSource(src.join('\n'), 'fixed').lines));
		expect(warnings).toEqual([]);
		expect(names(records[0]!.children)).toEqual(['A', 'B']);
	});
});

describe('IDENTIFICATION and ENVIRONMENT DIVISION without a DATA DIVISION header', () => {
	it('does not read their paragraphs as data entries', () => {
		const { records, warnings } = parse(`IDENTIFICATION DIVISION.
PROGRAM-ID. P.
AUTHOR. JOE BLOGGS. MONKEY WORKS INC.
ENVIRONMENT DIVISION.
CONFIGURATION SECTION.
SOURCE-COMPUTER. IBM-370.
WORKING-STORAGE SECTION.
01 R PIC X.`);
		expect(warnings).toEqual([]);
		expect(names(records)).toEqual(['R']);
	});

	it('accepts ID DIVISION and a section with no ENVIRONMENT DIVISION', () => {
		const { records, warnings } = parse(`ID DIVISION.
PROGRAM-ID. P.
LINKAGE SECTION.
01 L PIC X.`);
		expect(warnings).toEqual([]);
		expect(names(records)).toEqual(['L']);
	});

	it('warns once when records follow without a section header', () => {
		const { records, warnings } = parse(`IDENTIFICATION DIVISION.
PROGRAM-ID. P.
01 R.
  05 A PIC X.`);
		expect(records).toEqual([]);
		expect(warnings).toEqual([
			{ message: 'Line 3: level 01 is before DATA DIVISION or a SECTION header; entries there are not shown', line: 3 },
		]);
	});
});

describe('review fixes (header divisions)', () => {
	it('warns for any level number there, not only 01', () => {
		const { records, warnings } = parse(`ID DIVISION.
PROGRAM-ID. P.
05 A PIC X.`);
		expect(records).toEqual([]);
		expect(warnings[0]?.message).toContain('level 05 is before DATA DIVISION');
	});

	it('ends at LOCAL-STORAGE or FILE SECTION, in any case, keeping 77 levels', () => {
		const ls = parse(`identification division.
program-id. p.
environment division.
input-output section.
file-control.
    select f assign to x.
local-storage section.
77 counter pic 9.`);
		expect(ls.warnings).toEqual([]);
		expect(names(ls.records)).toEqual(['COUNTER']);
		const fs = parse(`ID DIVISION.
PROGRAM-ID. P.
FILE SECTION.
FD F.
01 REC PIC X(80).`);
		expect(fs.warnings).toEqual([]);
		expect(names(fs.records)).toEqual(['REC']);
	});
});

describe('header divisions: comment entries that start with a number', () => {
	it('warns once, naming the level-like word, rather than dropping silently', () => {
		const { records, warnings } = parse(`IDENTIFICATION DIVISION.
PROGRAM-ID. P.
DATE-WRITTEN. 01 JANUARY 2020.
WORKING-STORAGE SECTION.
01 R PIC X.`);
		expect(names(records)).toEqual(['R']);
		expect(warnings).toEqual([
			{ message: 'Line 3: level 01 is before DATA DIVISION or a SECTION header; entries there are not shown', line: 3 },
		]);
	});
});

describe('header divisions: a quote in a comment entry', () => {
	it("still finds the section after AUTHOR. JOE'S CODE.", () => {
		for (const src of [
			`IDENTIFICATION DIVISION.\nPROGRAM-ID. P.\nAUTHOR. JOE'S CODE.\nWORKING-STORAGE SECTION.\n01 R PIC X.`,
			`IDENTIFICATION DIVISION.\nAUTHOR. JOE'S CODE.\nDATA DIVISION.\nWORKING-STORAGE SECTION.\n01 R PIC X.`,
		]) {
			const { records, warnings } = parse(src);
			expect(warnings).toEqual([]);
			expect(names(records)).toEqual(['R']);
		}
		const fixed = ['       ID DIVISION.', "       AUTHOR. JOE'S CODE.", '       LINKAGE SECTION.', '       01  L  PIC X.'];
		const f = parseDataItems(tokenize(extractSource(fixed.join('\n'), 'fixed').lines));
		expect(f.warnings).toEqual([]);
		expect(names(f.records)).toEqual(['L']);
	});
});

describe('invalid level numbers', () => {
	// Level 0 once looped forever (and froze Obsidian) while 01 was being typed.
	it('skips level 0 with a warning instead of hanging', () => {
		const { records, warnings } = parse('WORKING-STORAGE SECTION.\n0');
		expect(records).toEqual([]);
		expect(warnings).toEqual([{ message: 'Line 2: invalid level number 0; entry skipped', line: 2 }]);
	});

	it('skips level 00 after other records, keeping them', () => {
		const { records, warnings } = parse('01 R. 05 A PIC X.\n00 B PIC X.');
		expect(names(records)).toEqual(['R']);
		expect(names(records[0].children)).toEqual(['A']);
		expect(warnings).toEqual([{ message: 'Line 2: invalid level number 00; entry skipped', line: 2 }]);
	});

	it('skips levels outside 01-49, 66, 77 and 88', () => {
		const { records, warnings } = parse('01 R.\n50 A PIC X.\n78 B PIC X.\n99 C PIC X.\n05 D PIC X.');
		expect(names(records[0].children)).toEqual(['D']);
		expect(warnings.map((w) => w.message)).toEqual([
			'Line 2: invalid level number 50; entry skipped',
			'Line 3: invalid level number 78; entry skipped',
			'Line 4: invalid level number 99; entry skipped',
		]);
	});
});
