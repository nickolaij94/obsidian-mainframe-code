import type { Warning } from '../preview/types';
import { makeRuler } from '../ruler';
import { type CardLine, type Cond, condFields, type FieldRef, parseProgram, type SortProgram } from './control';
import { display, unknownChar } from './ebcdic';
import { formatName, isNumeric, numberOf } from './fields';
import { ddGroup, type JclStep, parseJcl, SORT_PROGRAMS } from './jcl';
import { type RecordStatus, runProgram } from './run';

/**
 * SORT preview: a ` ```jcl preview ` block (a job with SORT steps, or bare
 * control statements) run over records from ` ```sortin ` blocks or from
 * in-stream SORTIN data. Pure TypeScript, like the COBOL layout preview.
 */

/** A ` ```sortin ` block as found in the note. */
export interface SortInputBlock {
	text: string;
	/** `dsn=NAME` on the fence: the block holds that dataset. */
	dsn?: string;
	lrecl?: number;
	recfm?: string;
}

export interface SortPreviewInput {
	code: string;
	/** Nearest first: a dataset name picks the first block with that dsn, else the first without one. */
	inputs: SortInputBlock[];
}

/** A coloured span over part of a record line (0-based, end exclusive). */
export interface Mark {
	start: number;
	end: number;
	field: number;
}

export interface RecordLine {
	text: string;
	marks: Mark[];
	/** Why the record was left out, when it was. */
	dropped?: string;
}

export interface FieldInfo {
	/** SORT key 1, INCLUDE field, … */
	role: string;
	spec: string;
	detail: string;
}

export interface RecordSection {
	label: string;
	ruler: string;
	lines: RecordLine[];
	fields: FieldInfo[];
	/** How each record's fields read: header row, then one row per record. */
	table?: string[][];
}

export interface SortStepModel {
	title?: string;
	sections: RecordSection[];
}

export interface SortPreviewModel {
	kind: 'sort';
	steps: SortStepModel[];
	warnings: string[];
	notes: string[];
}

const MAX_LINES = 5000;
const MAX_RECORDS = 2000;
const MAX_LRECL = 32760;
/** Characters drawn per block, over every section. */
const BLOCK_BUDGET = 200_000;
/** Rows in a "how fields read" table. */
const MAX_TABLE_ROWS = 200;
const MAX_WARNINGS = 200;
/** In-stream data records are 80-byte card images. */
const CARD = 80;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const formatWarning = (w: Warning, prefix = 'Line'): string => (w.line === undefined ? w.message : `${prefix} ${w.line}: ${w.message}`);

interface StepInput {
	records: string[];
	lrecl: number;
	/** Where the records came from, for the section label. */
	source: string;
}

/** Field roles marked on a section, with their colour slots. */
class FieldSet {
	readonly fields: (FieldRef & { info: FieldInfo })[] = [];

	add(f: FieldRef, role: string, spec: string, kind = formatName(f.fmt)) {
		const same = this.fields.find((x) => x.pos === f.pos && x.len === f.len && x.fmt === f.fmt);
		if (same) {
			if (!same.info.role.includes(role)) same.info.role += `, ${role}`;
			return;
		}
		const end = f.pos + f.len - 1;
		this.fields.push({
			...f,
			info: { role, spec, detail: `${f.len === 1 ? `column ${f.pos}` : `columns ${f.pos}–${end}`} · ${kind}` },
		});
	}

	marks(text: string): Mark[] {
		return this.fields
			.map((f, field) => ({ start: f.pos - 1, end: Math.min(text.length, f.pos - 1 + f.len), field }))
			.filter((m) => m.start < m.end);
	}
}

function addKeyFields(set: FieldSet, program: SortProgram) {
	const verb = program.mode === 'merge' ? 'MERGE' : 'SORT';
	program.keys.forEach((k, i) => {
		const role = program.keys.length === 1 ? `${verb} key` : `${verb} key ${i + 1}`;
		set.add(k, role, `${k.pos},${k.len},${k.fmt},${k.order}`);
		const f = set.fields.find((x) => x.pos === k.pos && x.len === k.len && x.fmt === k.fmt)!;
		if (!f.info.detail.includes('ending')) f.info.detail += k.order === 'A' ? ', ascending' : ', descending';
	});
	if (program.sum && !program.sum.none) {
		const sums = program.sum.fields;
		sums.forEach((f, i) => set.add(f, sums.length === 1 ? 'SUM field' : `SUM field ${i + 1}`, `${f.pos},${f.len},${f.fmt}`));
	}
}

function addCondFields(set: FieldSet, cond: Cond | undefined, verb: string) {
	if (!cond) return;
	if (cond.t === 'and' || cond.t === 'or') {
		addCondFields(set, cond.a, verb);
		addCondFields(set, cond.b, verb);
	} else if (cond.t === 'ss') set.add(cond.left, `${verb} field`, `${cond.left.pos},${cond.left.len},SS`, 'substring search');
	else condFields(cond).forEach((f) => set.add(f, `${verb} field`, `${f.pos},${f.len},${f.fmt}`));
}

/** How one field of one record reads, for the table. */
function cellOf(text: string, f: FieldRef): string {
	const raw = text.slice(f.pos - 1, f.pos - 1 + f.len);
	if (!isNumeric(f.fmt)) return display(raw);
	const n = numberOf(raw.padEnd(f.len, ' '), f.fmt);
	return n.invalid ? `${n.value} (${n.invalid})` : String(n.value);
}

const STATUS: Record<Exclude<RecordStatus, 'kept'>, string> = {
	skipped: 'skipped (SKIPREC)',
	omitted: '',
	stopped: 'not read (STOPAFT)',
};

export function buildSortPreview(input: SortPreviewInput): SortPreviewModel {
	const model: SortPreviewModel = { kind: 'sort', steps: [], warnings: [], notes: [] };
	if (input.code.split('\n').length > MAX_LINES) {
		model.notes.push('Too large to preview (over 5,000 lines)');
		return model;
	}
	const messages = new Set<string>();
	const hidden = new Set<string>();
	const add = (text: string) => {
		if (messages.has(text)) return;
		if (messages.size < MAX_WARNINGS) messages.add(text);
		else hidden.add(text);
	};
	let budget = BLOCK_BUDGET;
	let cutShort = false;
	const spend = (cost: number) => {
		if (budget < cost) {
			cutShort = true;
			return false;
		}
		budget -= cost;
		return true;
	};

	const job = parseJcl(input.code);
	/** Records each dataset holds once an earlier step wrote it. */
	const written = new Map<string, string[]>();

	const fromBlock = (dsn: string | undefined, where: string): StepInput | null => {
		const block = (dsn ? input.inputs.find((b) => b.dsn === dsn) : undefined) ?? input.inputs.find((b) => !b.dsn);
		if (!block) {
			add(`${where}: no records: add a sortin code block${dsn ? ` (or sortin dsn=${dsn})` : ''} before this block`);
			return null;
		}
		if (block.recfm?.startsWith('V')) {
			add(`${where}: variable-length records (recfm=${block.recfm.toLowerCase()}) are not supported by the preview`);
			return null;
		}
		// A block that ends with a newline has no empty last record.
		const lines = block.text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
		if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
		const odd = lines.map(unknownChar).find((c) => c !== null);
		if (odd) add(`sortin: '${odd}' has no EBCDIC 037 byte here: it reads as X'3F'`);
		const longest = Math.max(1, ...lines.map((l) => l.length));
		const lrecl = block.lrecl ?? longest;
		if (block.lrecl && longest > block.lrecl) add(`sortin: records longer than lrecl=${block.lrecl} are cut short`);
		return { records: lines, lrecl, source: dsn ? `DSN=${dsn}` : 'sortin block' };
	};

	const stepInput = (step: JclStep | null): StepInput | null => {
		if (!step) return fromBlock(undefined, 'SORTIN');
		const merge = !ddGroup(step, 'SORTIN').length;
		const names = merge
			? [...new Set(step.dds.map((d) => d.name).filter((n) => /^SORTIN\d\d$/.test(n)))].sort()
			: ['SORTIN'];
		const dds = names.flatMap((n) => ddGroup(step, n));
		if (dds.length === 0) {
			add(`Line ${step.line}: step ${step.name || '(unnamed)'} has no SORTIN DD statement`);
			return null;
		}
		const records: string[] = [];
		let lrecl = 0;
		const sources: string[] = [];
		for (const dd of dds) {
			const where = `Line ${dd.line}`;
			if (dd.recfm?.startsWith('V')) {
				add(`${where}: variable-length records (RECFM=${dd.recfm}) are not supported by the preview`);
				return null;
			}
			if (dd.inStream) {
				records.push(...dd.inStream.map((c) => c.text));
				lrecl = Math.max(lrecl, CARD);
				sources.push('in-stream');
			} else if (dd.dsn && written.has(dd.dsn)) {
				const recs = written.get(dd.dsn)!;
				records.push(...recs);
				lrecl = Math.max(lrecl, dd.lrecl ?? 0, ...recs.map((r) => r.length));
				sources.push(`DSN=${dd.dsn}`);
			} else {
				const block = fromBlock(dd.dsn, where);
				if (!block) return null;
				records.push(...block.records);
				const fromFence = input.inputs.find((b) => b.dsn === dd.dsn)?.lrecl ?? input.inputs.find((b) => !b.dsn)?.lrecl;
				lrecl = Math.max(lrecl, fromFence ?? dd.lrecl ?? block.lrecl);
				sources.push(block.source);
			}
		}
		return { records, lrecl, source: [...new Set(sources)].join(' + ') };
	};

	const runStep = (step: JclStep | null, cards: CardLine[]) => {
		const view: SortStepModel = { sections: [] };
		if (step) view.title = `${step.name || '(unnamed step)'} · PGM=${step.program}`;
		model.steps.push(view);

		const program = parseProgram(cards);
		program.errors.forEach((w) => add(formatWarning(w)));
		program.unsupported.forEach((w) => add(formatWarning(w)));
		program.notes.forEach((w) => add(formatWarning(w)));

		const src = stepInput(step);
		if (!src) return;
		if (src.records.length > MAX_RECORDS) {
			add(`only the first ${MAX_RECORDS.toLocaleString('en-US')} input records are previewed`);
			src.records = src.records.slice(0, MAX_RECORDS);
		}
		if (src.lrecl > MAX_LRECL) {
			add(`records over ${MAX_LRECL.toLocaleString('en-US')} bytes are not previewed`);
			return;
		}
		const ddNames = new Set(step?.dds.map((d) => d.name) ?? []);
		// Without JCL, SORTOUT gets the output only when no OUTFIL names other files.
		const sortout = !!step && ddNames.has('SORTOUT');
		if (step && program.outfil.length === 0 && !ddNames.has('SORTOUT')) {
			add(`Line ${step.line}: step ${step.name || '(unnamed)'} has no SORTOUT DD statement`);
		}
		const result = runProgram({ program, records: src.records, lrecl: src.lrecl, sortout });
		result.errors.forEach((w) => add(formatWarning(w)));
		result.warnings.forEach((w) => add(formatWarning(w)));
		result.notes.forEach((w) => model.notes.push(formatWarning(w)));

		// Input: marked with the fields read before any INREC.
		const inputFields = new FieldSet();
		addCondFields(inputFields, program.include, 'INCLUDE');
		addCondFields(inputFields, program.omit, 'OMIT');
		if (!program.inrec) addKeyFields(inputFields, program);
		const filterVerb = program.include ? 'INCLUDE' : 'OMIT';
		const reason = (s: RecordStatus) => (s === 'omitted' ? (program.include ? 'not picked by INCLUDE' : 'dropped by OMIT') : s === 'kept' ? undefined : STATUS[s]);
		const records = src.records.map((r) => (r.length >= src.lrecl ? r.slice(0, src.lrecl) : r.padEnd(src.lrecl, ' ')));
		const inputSection = section(
			`SORTIN · ${plural(records.length, 'record')} · ${plural(src.lrecl, 'byte')} · ${src.source}`,
			src.lrecl,
			records.map((text, i) => ({ text, dropped: reason(result.status[i] ?? 'kept') })),
			inputFields,
			program.include || program.omit ? filterVerb : undefined,
			spend,
		);
		if (inputSection) view.sections.push(inputSection);

		if (result.inrec) {
			const fields = new FieldSet();
			addKeyFields(fields, program);
			const s = section(
				`After INREC · ${plural(result.inrec.records.length, 'record')} · ${plural(result.inrec.length, 'byte')}`,
				result.inrec.length,
				result.inrec.records.map((text) => ({ text })),
				fields,
				undefined,
				spend,
			);
			if (s) view.sections.push(s);
		}

		const blocked = program.errors.length || program.unsupported.length || result.errors.length;
		if (blocked) {
			model.notes.push(
				program.errors.length || result.errors.length
					? `${step ? `${view.title}: ` : ''}no output: DFSORT would stop with the errors above`
					: `${step ? `${view.title}: ` : ''}no output: the preview cannot run every statement`,
			);
			return;
		}
		for (const out of result.outputs) {
			const s = section(
				`${out.name} · ${plural(out.records.length, 'record')} · ${plural(out.length, 'byte')}`,
				out.length,
				out.records.map((text) => ({ text })),
				new FieldSet(),
				undefined,
				spend,
			);
			if (s) view.sections.push(s);
			if (step) {
				const dd = ddGroup(step, out.name)[0];
				if (dd?.dsn) written.set(dd.dsn, out.records);
			}
		}
	};

	if (!job.isJcl) {
		runStep(null, input.code.split('\n').map((text, i) => ({ text: text.replace(/\r$/, ''), line: i + 1 })));
	} else {
		const sortSteps = job.steps.filter((s) => SORT_PROGRAMS.has(s.program));
		if (job.steps.some((s) => s.program === 'ICETOOL')) model.notes.push('ICETOOL steps are not previewed');
		if (sortSteps.length === 0) model.notes.push('No SORT step found (EXEC PGM=SORT or ICEMAN)');
		for (const step of sortSteps) {
			const control = ['SYSIN', 'SORTCNTL', 'DFSPARM'].map((n) => ddGroup(step, n)).find((g) => g.length > 0);
			const title = `${step.name || '(unnamed step)'} · PGM=${step.program}`;
			if (!control) {
				model.steps.push({ title, sections: [] });
				add(`Line ${step.line}: step ${step.name || '(unnamed)'} has no SYSIN DD statement`);
				continue;
			}
			const cards = control.flatMap((dd) => dd.inStream ?? []);
			const fromDataset = control.find((dd) => !dd.inStream);
			if (fromDataset) {
				model.steps.push({ title, sections: [] });
				add(`Line ${fromDataset.line}: control statements in ${fromDataset.dsn ? `DSN=${fromDataset.dsn}` : 'a dataset'} can't be read: put them in-stream (DD *)`);
				continue;
			}
			runStep(step, cards);
		}
	}

	model.warnings = [...messages];
	if (hidden.size > 0) model.warnings.push(`…and ${hidden.size.toLocaleString('en-US')} more warnings`);
	if (cutShort) model.notes.push('Preview cut short: this block shows too much to draw in full');
	return model;
}

function section(
	label: string,
	length: number,
	rows: { text: string; dropped?: string }[],
	fields: FieldSet,
	filterVerb: string | undefined,
	spend: (cost: number) => boolean,
): RecordSection | null {
	const lines: RecordLine[] = [];
	for (const row of rows) {
		if (!spend(Math.max(1, row.text.length))) break;
		const line: RecordLine = { text: display(row.text), marks: fields.marks(row.text) };
		if (row.dropped) line.dropped = row.dropped;
		lines.push(line);
	}
	if (lines.length === 0 && rows.length > 0) return null;
	const s: RecordSection = { label, ruler: makeRuler(length), lines, fields: fields.fields.map((f) => f.info) };
	if (fields.fields.length > 0 && rows.length > 0) {
		const header = ['#', ...fields.fields.map((f) => f.info.spec)];
		if (filterVerb) header.push(filterVerb);
		const table = [header];
		rows.slice(0, Math.min(lines.length, MAX_TABLE_ROWS)).forEach((row, i) => {
			const cells = [String(i + 1), ...fields.fields.map((f) => cellOf(row.text, f))];
			if (filterVerb) cells.push(row.dropped ?? 'kept');
			table.push(cells);
		});
		s.table = table;
	}
	return s;
}
