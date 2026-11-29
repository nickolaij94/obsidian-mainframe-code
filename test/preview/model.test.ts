import { describe, expect, it } from 'vitest';
import { buildPreview } from '../../src/preview/model';
import { makeRuler } from '../../src/ruler';

const code = `WORKING-STORAGE SECTION.
01 WS-COUNT PIC S9(4) COMP.
01 DETAIL-LINE.
  05 FILLER PIC X VALUE SPACE.
  05 CUST-NAME PIC X(20).
  05 FILLER PIC X(2) VALUE SPACES.
  05 CUST-BAL PIC $$,$$$,$$9.99-.`;

describe('makeRuler', () => {
	it('draws ISPF style', () => {
		expect(makeRuler(12)).toBe('----+----1--');
		expect(makeRuler(20)).toBe('----+----1----+----2');
	});
});

describe('buildPreview', () => {
	it('previews print lines and skips others', () => {
		const m = buildPreview({ code, format: 'free' });
		expect(m.sections).toHaveLength(1);
		expect(m.sections[0]).toMatchObject({ record: 'DETAIL-LINE', length: 37 });
		expect(m.sections[0]!.lines).toHaveLength(3);
		expect(m.sections[0]!.ruler).toHaveLength(37);
		expect(m.notes).toContain('1 record skipped: not a print line');
	});

	it('shows named records with a warning', () => {
		const m = buildPreview({ code, format: 'free', names: ['WS-COUNT'] });
		expect(m.sections).toHaveLength(1);
		expect(m.sections[0]).toMatchObject({ record: 'WS-COUNT', lines: ['##'] });
		expect(m.warnings.some((w) => w.includes('USAGE'))).toBe(true);
		expect(buildPreview({ code, format: 'free', names: ['NOPE'] }).warnings).toContain('preview=: no record NOPE');
	});

	it('renders sample rows in order', () => {
		const m = buildPreview({ code, format: 'free', sample: 'DETAIL-LINE: CUST-NAME = ACME\nDETAIL-LINE\nNOPE' });
		expect(m.sections).toHaveLength(1);
		expect(m.sections[0]!.record).toBe('DETAIL-LINE');
		expect(m.sections[0]!.lines).toHaveLength(2);
		expect(m.sections[0]!.lines[0]!.slice(1, 5)).toBe('ACME');
		expect(m.warnings).toContain('Sample line 3: no record NOPE');
	});

	it('notes an ignored preview= list and extra sample blocks', () => {
		const m = buildPreview({ code, format: 'free', names: ['WS-COUNT'], sample: 'DETAIL-LINE', extraSample: true });
		expect(m.notes).toContain('preview= list ignored: the sample block decides which records show');
		expect(m.warnings).toContain('Only the first cobol-sample block is used');
	});

	it('prefixes sample syntax warnings once', () => {
		const m = buildPreview({ code, format: 'free', sample: 'A B C' });
		expect(m.warnings).toEqual(['Sample line 1: expected RECORD or RECORD: FIELD = value']);
	});

	it('reports when nothing is found', () => {
		expect(buildPreview({ code: '', format: 'free' }).notes).toEqual(['No print lines found']);
		const m = buildPreview({ code: 'PROCEDURE DIVISION.\n    DISPLAY "HI".', format: 'free' });
		expect(m.notes).toEqual(['No print lines found']);
		expect(m.sections).toEqual([]);
	});

	it('refuses oversized blocks', () => {
		const m = buildPreview({ code: 'X\n'.repeat(5000), format: 'free' });
		expect(m.sections).toEqual([]);
		expect(m.notes).toEqual(['Too large to preview (over 5,000 lines)']);
	});
});

describe('oversized records (a hostile block must not hang the app)', () => {
	const run = (code: string, names?: string[], sample?: string) =>
		buildPreview({ code, format: 'free', names, sample, extraSample: false });

	it('refuses records longer than 32,760 bytes, quickly', () => {
		const start = Date.now();
		const m = run('01 R. 05 G OCCURS 1000. 10 H OCCURS 1000. 15 I OCCURS 1000. 20 A PIC X.', ['R']);
		expect(Date.now() - start).toBeLessThan(1000);
		expect(m.sections).toEqual([]);
		expect(m.warnings).toContain('Line 1: R: 1,000,000,000 bytes is more than a record can hold (32,760); not shown');
	});

	it('refuses records with too many fields even when they take no bytes', () => {
		const start = Date.now();
		const m = run('01 R. 05 G OCCURS 99999999.', ['R']);
		expect(Date.now() - start).toBeLessThan(1000);
		expect(m.sections).toEqual([]);
		expect(m.warnings.some((w) => w.includes('too many fields to lay out (limit 32,760); not shown'))).toBe(true);
	});

	it('does not lay out a huge record just to decide whether it is a print line', () => {
		const start = Date.now();
		const m = run('01 R. 05 G OCCURS 1000. 10 H OCCURS 1000. 15 I OCCURS 1000. 20 A PIC X.');
		expect(Date.now() - start).toBeLessThan(1000);
		expect(m.sections).toEqual([]);
	});

	it('refuses them when a sample row names them', () => {
		const m = run('01 R. 05 A PIC X OCCURS 40000.', undefined, 'R');
		expect(m.sections).toEqual([]);
		expect(m.warnings.some((w) => w.includes('40,000 bytes is more than a record can hold'))).toBe(true);
	});

	it('still shows a record at the limit', () => {
		const m = run('01 R. 05 A PIC X(32760) VALUE "Z".', ['R']);
		expect(m.sections[0]?.length).toBe(32760);
	});
});

describe('review fixes (security: work limits)', () => {
	const run = (code: string, names?: string[], sample?: string) =>
		buildPreview({ code, format: 'free', names, sample, extraSample: false });
	const fast = (f: () => unknown) => {
		const start = Date.now();
		f();
		expect(Date.now() - start).toBeLessThan(1500);
	};

	it('refuses an OCCURS group whose children are all REDEFINES', () => {
		fast(() => {
			const m = run('01 R. 05 Z PIC X. 05 G OCCURS 100000. 10 H OCCURS 100000. 15 I REDEFINES Z PIC X.', ['R']);
			expect(m.warnings.some((w) => w.includes('too many fields to lay out'))).toBe(true);
		});
	});

	it('refuses an OCCURS count too large to be a number', () => {
		fast(() => {
			const m = run(`01 R. 05 Z PIC X. 05 G OCCURS ${'9'.repeat(400)}. 10 H REDEFINES Z PIC X.`, ['R']);
			expect(m.sections).toEqual([]);
			expect(m.warnings.some((w) => w.includes('not shown'))).toBe(true);
			expect(m.warnings.some((w) => /∞|NaN|Infinity/.test(w))).toBe(false);
		});
	});

	it('cuts short a block with many large records', () => {
		const code = Array.from({ length: 1000 }, (_, i) => `01 R${i}. 05 FILLER PIC X(32758) VALUE 'A'. 05 B PIC Z9.`).join('\n');
		fast(() => {
			const m = run(code);
			expect(m.sections.length).toBeLessThan(10);
			expect(m.notes).toContain('Preview cut short: this block prints too much to show in full');
		});
	});

	it('cuts short a sample block with thousands of rows', () => {
		fast(() => {
			const m = run("01 R. 05 FILLER PIC X(133) VALUE 'A'.", undefined, 'R\n'.repeat(5000));
			const rows = m.sections.reduce((n, s) => n + s.lines.length, 0);
			expect(rows).toBeLessThan(2000);
			expect(m.notes).toContain('Preview cut short: this block prints too much to show in full');
		});
	});

	it('leaves normal blocks alone', () => {
		const m = run("01 R. 05 FILLER PIC X(133) VALUE 'A'.", undefined, 'R\n'.repeat(100));
		expect(m.sections[0]?.lines).toHaveLength(100);
		expect(m.notes).toEqual([]);
	});
});

describe('review fixes (security: many distinct large pictures)', () => {
	it('stops reading pictures once the block has expanded too many positions', () => {
		const code = Array.from({ length: 1000 }, (_, i) => `01 R${i}. 05 FILLER PIC X(${32000 - i}) VALUE 'A'. 05 B PIC Z9.`).join('\n');
		const start = Date.now();
		const m = buildPreview({ code, format: 'free', extraSample: false });
		expect(Date.now() - start).toBeLessThan(1500);
		expect(m.warnings.some((w) => w.includes('PICTUREs in this block are too large in all'))).toBe(true);
	});
});

describe('review fixes (security: sample keys and warnings)', () => {
	it('checks thousands of unknown keys quickly', () => {
		const sample = 'R: ' + Array.from({ length: 20000 }, (_, i) => `Q${i} = 1`).join(', ');
		const start = Date.now();
		const m = buildPreview({ code: '01 R. 05 G OCCURS 16000 VALUE SPACES. 10 H PIC X.', format: 'free', sample, extraSample: false });
		expect(Date.now() - start).toBeLessThan(1500);
		expect(m.warnings.length).toBeLessThanOrEqual(201);
	});

	it('caps the warnings listed and counts the rest', () => {
		const sample = Array.from({ length: 3000 }, (_, r) => 'R: ' + Array.from({ length: 30 }, (_, i) => `Q${r}X${i} = 1`).join(', ')).join('\n');
		const start = Date.now();
		const m = buildPreview({ code: "01 R. 05 FILLER PIC X(10) VALUE 'A'.", format: 'free', sample, extraSample: false });
		expect(Date.now() - start).toBeLessThan(1500);
		expect(m.warnings).toHaveLength(201);
		expect(m.warnings[200]).toMatch(/^…and [\d,]+ more warnings$/);
	});

	it('still names the group VALUE that holds a key', () => {
		const m = buildPreview({ code: '01 R. 05 G VALUE SPACES. 10 H PIC X. 05 FILLER PIC X VALUE "A".', format: 'free', sample: 'R: H = 1', extraSample: false });
		expect(m.warnings).toContain('R: H is inside group VALUE G, value ignored');
	});
});
