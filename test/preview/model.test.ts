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
		expect(m.warnings.some((w) => w.includes('more than 32,760 fields; not shown'))).toBe(true);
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
