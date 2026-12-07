import type { CardLine } from './control';

/**
 * Just enough JCL to preview SORT steps: EXEC statements, DD statements
 * (with continuation lines and concatenations) and in-stream data. The
 * in-stream rules match the highlighter (src/jcl/highlighter.ts): `DD *`
 * data ends at `/*`, at the DLM= delimiter or at the next `//` statement;
 * `DD DATA` data ends only at `/*` or the delimiter.
 */

export interface DdStatement {
	/** DD name, uppercase; for `//STEP.SYSIN` the part after the dot. Empty for a concatenation. */
	name: string;
	line: number;
	inStream?: CardLine[];
	dsn?: string;
	lrecl?: number;
	recfm?: string;
	sysout: boolean;
}

export interface JclStep {
	name: string;
	/** PGM= value, or the procedure name. Uppercase. */
	program: string;
	line: number;
	dds: DdStatement[];
}

export interface JclJob {
	/** The block holds JCL statements (`//` lines); otherwise it is bare control statements. */
	isJcl: boolean;
	steps: JclStep[];
}

/** Top-level operands: commas inside parentheses and quotes don't split. */
export function splitJclOperands(text: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let quoted = false;
	let cur = '';
	for (const ch of text) {
		if (ch === "'") quoted = !quoted;
		else if (!quoted && ch === '(') depth++;
		else if (!quoted && ch === ')') depth--;
		if (ch === ',' && depth === 0 && !quoted) {
			out.push(cur);
			cur = '';
		} else cur += ch;
	}
	if (cur) out.push(cur);
	return out;
}

/** The operand field: up to the first blank outside quotes. */
function operandField(text: string): string {
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i]!;
		if (ch === "'") quoted = !quoted;
		else if (ch === ' ' && !quoted) return text.slice(0, i);
	}
	return text;
}

const unquote = (v: string) => (/^'.*'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : v);

export function parseJcl(text: string): JclJob {
	const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
	const job: JclJob = { isJcl: lines.some((l) => l.startsWith('//')), steps: [] };
	if (!job.isJcl) return job;
	let step: JclStep | null = null;
	let i = 0;
	while (i < lines.length) {
		const line = lines[i]!;
		const m = line.startsWith('//*') ? null : /^\/\/(\S*)\s+(\S+)(?:\s+(.*))?$/.exec(line.slice(0, 71));
		if (!m) {
			i++;
			continue;
		}
		const start = i;
		const name = m[1]!.toUpperCase();
		const op = m[2]!.toUpperCase();
		let operands = operandField(m[3] ?? '');
		i++;
		// Continuation: a trailing comma, then `//` lines with a blank name field.
		while (operands.endsWith(',') && i < lines.length) {
			const next = lines[i]!;
			if (next.startsWith('//*')) {
				i++;
				continue;
			}
			if (!/^\/\/ /.test(next)) break;
			operands += operandField(next.slice(2, 71).trimStart());
			i++;
		}
		if (op === 'EXEC') {
			const parts = splitJclOperands(operands);
			const first = parts[0] ?? '';
			const pgm = /^(?:PGM|PROC)=(.*)$/i.exec(first);
			step = { name, program: (pgm ? pgm[1]! : first).toUpperCase(), line: start + 1, dds: [] };
			job.steps.push(step);
			continue;
		}
		if (op !== 'DD' || !step) continue;
		const parts = splitJclOperands(operands);
		const kv = new Map<string, string>();
		for (const p of parts) {
			const eq = p.indexOf('=');
			if (eq > 0) kv.set(p.slice(0, eq).toUpperCase(), p.slice(eq + 1));
		}
		const dd: DdStatement = {
			name: name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : name,
			line: start + 1,
			sysout: kv.has('SYSOUT'),
		};
		const dsn = kv.get('DSN') ?? kv.get('DSNAME');
		if (dsn) dd.dsn = unquote(dsn).toUpperCase();
		const lrecl = /(?:^|[,(])LRECL=(\d+)/i.exec(operands);
		if (lrecl) dd.lrecl = Number(lrecl[1]);
		const recfm = /(?:^|[,(])RECFM=(\w+)/i.exec(operands);
		if (recfm) dd.recfm = recfm[1]!.toUpperCase();
		const kind = /^(\*|DATA)$/i.exec(parts[0] ?? '');
		if (kind) {
			const dlmValue = kv.get('DLM');
			const dlm = dlmValue ? unquote(dlmValue) : '/*';
			const star = kind[1] === '*';
			const data: CardLine[] = [];
			while (i < lines.length) {
				const t = lines[i]!;
				if (t.startsWith(dlm)) {
					i++;
					break;
				}
				if (star && t.startsWith('//')) break;
				data.push({ text: t, line: i + 1 });
				i++;
			}
			dd.inStream = data;
		}
		step.dds.push(dd);
	}
	return job;
}

/** Programs that are DFSORT (or a compatible sort) when run directly. */
export const SORT_PROGRAMS = new Set(['SORT', 'ICEMAN', 'DFSORT', 'SYNCSORT', 'SORTD']);

/** A DD and the unnamed DDs concatenated after it. */
export function ddGroup(step: JclStep, name: string): DdStatement[] {
	const out: DdStatement[] = [];
	let inGroup = false;
	for (const dd of step.dds) {
		if (dd.name === name) {
			inGroup = true;
			out.push(dd);
		} else if (dd.name === '' && inGroup) out.push(dd);
		else inGroup = false;
	}
	return out;
}
