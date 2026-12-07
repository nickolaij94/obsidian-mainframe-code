import { describe, expect, it } from 'vitest';
import { parseJcl } from '../../src/sort/jcl';
import { buildSortPreview, type SortPreviewModel } from '../../src/sort/model';
import { makeRuler } from '../../src/ruler';

const job = (...lines: string[]) => lines.join('\n');

const labels = (m: SortPreviewModel) => m.steps.flatMap((s) => s.sections.map((x) => x.label));
const out = (m: SortPreviewModel, name: string, step = 0) =>
	m.steps[step]!.sections.find((s) => s.label.startsWith(`${name} ·`))?.lines.map((l) => l.text.trimEnd());

describe('parseJcl', () => {
	it('reads steps, continued DDs, in-stream data and delimiters', () => {
		const j = parseJcl(
			job(
				"//J        JOB (A),'X'",
				'//* comment',
				'//S1       EXEC PGM=SORT,PARM=X',
				'//SORTIN   DD DSN=A.B,',
				'//            DISP=SHR,DCB=(RECFM=FB,LRECL=40)',
				'//         DD *',
				'IN1',
				'//SORTOUT  DD DSN=&&T,DISP=(,PASS)',
				'//SYSIN    DD DATA,DLM=@@',
				'  SORT FIELDS=COPY',
				'//NOT A STATEMENT',
				'@@',
				'//S2       EXEC ICEMAN',
			),
		);
		expect(j.isJcl).toBe(true);
		expect(j.steps.map((s) => [s.name, s.program, s.line])).toEqual([
			['S1', 'SORT', 3],
			['S2', 'ICEMAN', 13],
		]);
		const dds = j.steps[0]!.dds;
		expect(dds.map((d) => d.name)).toEqual(['SORTIN', '', 'SORTOUT', 'SYSIN']);
		expect(dds[0]).toMatchObject({ dsn: 'A.B', lrecl: 40, recfm: 'FB' });
		expect(dds[1]!.inStream).toEqual([{ text: 'IN1', line: 7 }]);
		expect(dds[2]!.dsn).toBe('&&T');
		expect(dds[3]!.inStream!.map((c) => c.text)).toEqual(['  SORT FIELDS=COPY', '//NOT A STATEMENT']);
	});

	it('treats a block without // lines as bare control statements', () => {
		expect(parseJcl('  SORT FIELDS=COPY').isJcl).toBe(false);
	});
});

describe('buildSortPreview', () => {
	const data = 'SMITH     00120Y\nadams     00050Y\nJONES     0012}N\n';

	it('runs bare control statements over the sortin block', () => {
		const m = buildSortPreview({ code: "  INCLUDE COND=(16,1,CH,EQ,C'Y')\n  SORT FIELDS=(11,5,ZD,D)", inputs: [{ text: data }] });
		expect(m.warnings).toEqual([]);
		expect(labels(m)).toEqual(['SORTIN · 3 records · 16 bytes · sortin block', 'SORTOUT · 2 records · 16 bytes']);
		expect(out(m, 'SORTOUT')).toEqual(['SMITH     00120Y', 'adams     00050Y']);
		const input = m.steps[0]!.sections[0]!;
		expect(input.ruler).toBe(makeRuler(16));
		expect(input.lines[2]!.dropped).toBe('not picked by INCLUDE');
		expect(input.fields.map((f) => [f.role, f.spec, f.detail])).toEqual([
			['INCLUDE field', '16,1,CH', 'column 16 · character'],
			['SORT key', '11,5,ZD,D', 'columns 11–15 · zoned decimal, descending'],
		]);
		expect(input.lines[0]!.marks).toEqual([
			{ start: 15, end: 16, field: 0 },
			{ start: 10, end: 15, field: 1 },
		]);
		expect(input.table).toEqual([
			['#', '16,1,CH', '11,5,ZD,D', 'INCLUDE'],
			['1', 'Y', '120', 'kept'],
			['2', 'Y', '50', 'kept'],
			['3', 'N', '-120', 'not picked by INCLUDE'],
		]);
	});

	it('uses lrecl= from the sortin fence', () => {
		const m = buildSortPreview({ code: '  SORT FIELDS=COPY', inputs: [{ text: 'AB', lrecl: 5 }] });
		expect(labels(m)[1]).toBe('SORTOUT · 1 record · 5 bytes');
	});

	it('marks key fields on the INREC section when INREC moves them', () => {
		const m = buildSortPreview({ code: '  INREC BUILD=(11,5,1,10)\n  SORT FIELDS=(1,5,ZD,A)', inputs: [{ text: data }] });
		const [input, inrec] = m.steps[0]!.sections;
		expect(input!.fields).toEqual([]);
		expect(inrec!.label).toBe('After INREC · 3 records · 15 bytes');
		expect(inrec!.fields.map((f) => f.spec)).toEqual(['1,5,ZD,A']);
		expect(out(m, 'SORTOUT')![0]).toBe('0012}JONES');
	});

	it('previews every SORT step, reads in-stream SORTIN and passes datasets between steps', () => {
		const m = buildSortPreview({
			code: job(
				'//J      JOB 1',
				'//S1     EXEC PGM=SORT',
				'//SORTIN DD *',
				'B',
				'A',
				'/*',
				'//SORTOUT DD DSN=&&MID,DISP=(,PASS)',
				'//SYSIN  DD *',
				'  SORT FIELDS=(1,1,CH,A)',
				'/*',
				'//S2     EXEC PGM=ICEMAN',
				'//SORTIN DD DSN=&&MID,DISP=(OLD,DELETE)',
				'//SORTOUT DD SYSOUT=*',
				'//SYSIN  DD *',
				'  SORT FIELDS=(1,1,CH,D)',
			),
			inputs: [],
		});
		expect(m.warnings).toEqual([]);
		expect(m.steps.map((s) => s.title)).toEqual(['S1 · PGM=SORT', 'S2 · PGM=ICEMAN']);
		expect(labels(m)).toEqual([
			'SORTIN · 2 records · 80 bytes · in-stream',
			'SORTOUT · 2 records · 80 bytes',
			'SORTIN · 2 records · 80 bytes · DSN=&&MID',
			'SORTOUT · 2 records · 80 bytes',
		]);
		expect(out(m, 'SORTOUT', 0)).toEqual(['A', 'B']);
		expect(out(m, 'SORTOUT', 1)).toEqual(['B', 'A']);
	});

	it('picks a sortin block by dsn, then the plain one', () => {
		const code = job('//S EXEC PGM=SORT', '//SORTIN DD DSN=MY.DATA', '//SORTOUT DD SYSOUT=*', '//SYSIN DD *', '  OPTION COPY');
		const m = buildSortPreview({ code, inputs: [{ text: 'PLAIN' }, { text: 'MINE', dsn: 'MY.DATA' }] });
		expect(out(m, 'SORTOUT')).toEqual(['MINE']);
		expect(out(buildSortPreview({ code, inputs: [{ text: 'PLAIN' }] }), 'SORTOUT')).toEqual(['PLAIN']);
	});

	it('explains what is missing', () => {
		const noData = buildSortPreview({ code: '  SORT FIELDS=COPY', inputs: [] });
		expect(noData.warnings[0]).toMatch(/add a sortin code block/);
		const noStep = buildSortPreview({ code: '//J JOB 1\n//S EXEC PGM=IEFBR14', inputs: [] });
		expect(noStep.notes).toContain('No SORT step found (EXEC PGM=SORT or ICEMAN)');
		const noSysin = buildSortPreview({ code: '//S EXEC PGM=SORT\n//SORTIN DD *\nA', inputs: [] });
		expect(noSysin.warnings[0]).toMatch(/no SYSIN/);
		const vb = buildSortPreview({ code: '  OPTION COPY', inputs: [{ text: 'A', recfm: 'VB' }] });
		expect(vb.warnings[0]).toMatch(/variable-length/);
	});

	it('shows the input but no output when DFSORT would stop or the preview cannot run a statement', () => {
		const bad = buildSortPreview({ code: '  SORT FIELDS=(1,30,CH,A)', inputs: [{ text: data }] });
		expect(bad.warnings).toEqual(['SORT field 1,30,CH ends at column 30, past the 16-byte record']);
		expect(labels(bad)).toEqual(['SORTIN · 3 records · 16 bytes · sortin block']);
		expect(bad.notes).toContain('no output: DFSORT would stop with the errors above');
		const unsupported = buildSortPreview({ code: '  SORT FIELDS=COPY\n  OUTREC IFTHEN=(WHEN=INIT,BUILD=(1,5))', inputs: [{ text: data }] });
		expect(unsupported.warnings).toEqual(['Line 2: OUTREC IFTHEN= is not supported by the preview']);
		expect(unsupported.notes).toContain('no output: the preview cannot run every statement');
	});

	it('shows unprintable bytes as dots', () => {
		const m = buildSortPreview({ code: "  OPTION COPY\n  OUTREC BUILD=(1,1,X'00',C'B')", inputs: [{ text: 'A' }] });
		expect(out(m, 'SORTOUT')).toEqual(['A·B']);
	});

	it('bounds the work per block', () => {
		const big = Array.from({ length: 3000 }, (_, i) => String(i).padStart(100, '0')).join('\n');
		const m = buildSortPreview({ code: '  SORT FIELDS=(1,100,CH,D)', inputs: [{ text: big }] });
		expect(m.warnings).toContain('only the first 2,000 input records are previewed');
		expect(m.notes).toContain('Preview cut short: this block shows too much to draw in full');
	});
});

describe('field labels', () => {
	it('labels substring searches', () => {
		const m = buildSortPreview({ code: "  OPTION COPY\n  OMIT COND=(1,10,SS,EQ,C'ON')", inputs: [{ text: 'JONES' }] });
		expect(m.steps[0]!.sections[0]!.fields).toEqual([{ role: 'OMIT field', spec: '1,10,SS', detail: 'columns 1–10 · substring search' }]);
	});
});
