import type { Warning } from '../preview/types';
import { bytesOf, textOf } from './ebcdic';
import type { BuildItem, Cond, Edit, FieldRef, Outfil, SortProgram } from './control';
import { condFields } from './control';
import {
	compareBytes,
	compareKeys,
	asciiOf,
	digitsOf,
	encodeNumber,
	isNumeric,
	keyOf,
	numberOf,
	type KeyValue,
} from './fields';

/**
 * Runs a SortProgram over fixed-length records, in DFSORT's order:
 * SKIPREC, INCLUDE/OMIT, STOPAFT, INREC, SORT/MERGE/COPY, SUM, OUTREC, OUTFIL.
 */

export type RecordStatus = 'kept' | 'skipped' | 'omitted' | 'stopped';

export interface Output {
	name: string;
	records: string[];
	length: number;
}

export interface RunResult {
	status: RecordStatus[];
	inrec?: { records: string[]; length: number };
	outputs: Output[];
	/** Record lengths after each stage. */
	lengths: { input: number; inrec: number; outrec: number };
	errors: Warning[];
	warnings: Warning[];
	notes: Warning[];
}

export interface RunInput {
	program: SortProgram;
	records: string[];
	lrecl: number;
	/** The job has a SORTOUT DD (or there is no JCL): the regular output goes there. */
	sortout: boolean;
}

const fieldText = (f: FieldRef) => `${f.pos},${f.len},${f.fmt}`;

/** Length of the text an edit writes. */
function editLength(edit: Edit, fieldLen: number): number {
	if (edit.length !== undefined) return edit.length;
	return edit.mask === 'M11' ? digitsOf(edit.fmt, fieldLen) : edit.mask.length;
}

/** COUNT is edited as a 15-digit number. */
const COUNT_LEN = 15;

function itemLength(item: BuildItem, inLen: number): number {
	switch (item.t) {
		case 'field':
			if (item.edit) return editLength(item.edit, item.len ?? 0);
			return item.len ?? Math.max(0, inLen - item.pos + 1);
		case 'bytes':
			return item.bytes.length;
		case 'seqnum':
			return item.len;
		case 'count':
			return editLength(item.edit, COUNT_LEN);
		default:
			return 0;
	}
}

/**
 * Static checks of a BUILD or OVERLAY against the record it reads, and the
 * length of the records it makes (the longest, when `/` makes several).
 */
function checkReformat(r: { kind: 'build' | 'overlay'; items: BuildItem[] }, inLen: number, where: string, errors: string[]): number {
	let cur = 0;
	let longest = 0;
	for (const item of r.items) {
		if (item.t === 'col') {
			if (r.kind === 'build' && item.col - 1 < cur) {
				errors.push(`${where}: column ${item.col}: the output is already ${cur} bytes long there`);
			}
			cur = item.col - 1;
			continue;
		}
		if (item.t === 'newrec') {
			longest = Math.max(longest, cur);
			cur = 0;
			continue;
		}
		if (item.t === 'field') {
			const end = item.len === undefined ? item.pos : item.pos + item.len - 1;
			if (end > inLen) {
				errors.push(`${where}: field ${item.pos}${item.len ? `,${item.len}` : ''} ends at column ${end}, past the ${inLen}-byte record`);
			}
		}
		cur += itemLength(item, inLen);
	}
	longest = Math.max(longest, cur);
	return r.kind === 'overlay' ? Math.max(inLen, longest) : longest;
}

function checkFields(fields: FieldRef[], len: number, where: string, errors: string[]) {
	for (const f of fields) {
		const end = f.pos + f.len - 1;
		if (end > len) errors.push(`${where} field ${fieldText(f)} ends at column ${end}, past the ${len}-byte record`);
	}
}

function edited(value: bigint, edit: Edit, fieldLen: number): { text: string; overflow: boolean } {
	const mask = edit.mask === 'M11' ? 'T'.repeat(digitsOf(edit.fmt, fieldLen)) : edit.mask;
	const n = [...mask].filter((c) => c === 'I' || c === 'T').length;
	const all = (value < 0n ? -value : value).toString();
	const digits = all.padStart(n, '0').slice(-n);
	let out = '';
	let k = 0;
	let significant = false;
	for (const c of mask) {
		if (c === 'I' || c === 'T') {
			const d = digits[k++]!;
			if (c === 'T' || d !== '0') significant = true;
			out += significant ? d : ' ';
		} else out += significant ? c : ' ';
	}
	if (edit.length !== undefined) out = out.length > edit.length ? out.slice(out.length - edit.length) : out.padStart(edit.length, ' ');
	return { text: out, overflow: all.length > n };
}

const swapCase = (text: string, tran: 'LTOU' | 'UTOL') => (tran === 'LTOU' ? text.toUpperCase() : text.toLowerCase());

function seqText(value: bigint, fmt: 'ZD' | 'PD' | 'BI', len: number): string {
	const limit = fmt === 'ZD' ? 10n ** BigInt(len) : fmt === 'PD' ? 10n ** BigInt(len * 2 - 1) : 1n << BigInt(len * 8);
	// Sequence numbers wrap: only the low-order digits are kept.
	const v = ((value % limit) + limit) % limit;
	return encodeNumber(v, fmt, len)!;
}

interface Context {
	seq: number;
	count: number;
	warn: (message: string) => void;
}

/** One record through BUILD (several records when it has `/`) or OVERLAY. */
function reformat(rec: string, r: { kind: 'build' | 'overlay'; items: BuildItem[] }, ctx: Context): string[] {
	const pieces: string[] = [];
	const value = (item: BuildItem): string => {
		switch (item.t) {
			case 'field': {
				let text = item.len === undefined ? rec.slice(item.pos - 1) : rec.slice(item.pos - 1, item.pos - 1 + item.len).padEnd(item.len, ' ');
				if (item.tran) text = swapCase(text, item.tran);
				if (item.edit) {
					const value = numberOf(text, item.edit.fmt).value;
					const e = edited(value, item.edit, item.len ?? text.length);
					if (value < 0n) ctx.warn(`field ${item.pos},${item.len},${item.edit.fmt} has negative values: an edit without SIGNS= drops the minus sign`);
					if (e.overflow) ctx.warn(`field ${item.pos},${item.len},${item.edit.fmt} has more digits than its edit pattern: high-order digits are lost`);
					text = e.text;
				}
				return text;
			}
			case 'bytes':
				return textOf(item.bytes);
			case 'seqnum':
				return seqText(item.start + item.incr * BigInt(ctx.seq), item.fmt, item.len);
			case 'count':
				return edited(BigInt(ctx.count), item.edit, COUNT_LEN).text;
			default:
				return '';
		}
	};
	if (r.kind === 'overlay') {
		let out = rec;
		let at = 0;
		for (const item of r.items) {
			if (item.t === 'col') {
				at = item.col - 1;
				continue;
			}
			const v = value(item);
			out = out.padEnd(at, ' ');
			out = out.slice(0, at) + v + out.slice(at + v.length);
			at += v.length;
		}
		ctx.seq++;
		return [out];
	}
	let cur = '';
	for (const item of r.items) {
		if (item.t === 'col') cur = cur.padEnd(item.col - 1, ' ');
		else if (item.t === 'newrec') {
			pieces.push(cur);
			cur = '';
		} else cur += value(item);
	}
	pieces.push(cur);
	ctx.seq++;
	return pieces;
}

function constBytes(bytes: number[], pad: number, len: number): number[] {
	const out = bytes.slice(0, len);
	while (out.length < len) out.push(pad);
	return out;
}

function test(op: string, c: number): boolean {
	switch (op) {
		case 'EQ':
			return c === 0;
		case 'NE':
			return c !== 0;
		case 'GT':
			return c > 0;
		case 'GE':
			return c >= 0;
		case 'LT':
			return c < 0;
		default:
			return c <= 0;
	}
}

const slice = (rec: string, f: FieldRef) => rec.slice(f.pos - 1, f.pos - 1 + f.len).padEnd(f.len, ' ');

const sign = (v: bigint) => (v < 0n ? -1 : v > 0n ? 1 : 0);

/** Whether a record satisfies a condition. */
export function evalCond(c: Cond, rec: string): boolean {
	switch (c.t) {
		case 'all':
			return true;
		case 'none':
			return false;
		case 'and':
			return evalCond(c.a, rec) && evalCond(c.b, rec);
		case 'or':
			return evalCond(c.a, rec) || evalCond(c.b, rec);
		case 'ss': {
			const hay = bytesOf(slice(rec, c.left));
			let found = false;
			for (let i = 0; !found && i + c.bytes.length <= hay.length; i++) {
				found = c.bytes.every((b, k) => hay[i + k] === b);
			}
			return c.op === 'EQ' ? found : !found;
		}
		case 'cmp': {
			const left = slice(rec, c.left);
			const r = c.right;
			let cmp: number;
			if ('t' in r) {
				if (r.t === 'num') cmp = sign(numberOf(left, c.left.fmt).value - r.value);
				else if (c.left.fmt === 'AC') {
					const k = constBytes(r.bytes, r.pad, c.left.len);
					cmp = compareBytes(asciiOf(left), asciiOf(textOf(k)));
				} else cmp = compareBytes(bytesOf(left), constBytes(r.bytes, r.pad, c.left.len));
			} else {
				const right = slice(rec, r);
				if (isNumeric(c.left.fmt) && c.left.fmt !== 'BI') {
					cmp = sign(numberOf(left, c.left.fmt).value - numberOf(right, r.fmt).value);
				} else {
					// The shorter field is padded with blanks.
					const n = Math.max(left.length, right.length);
					const a = c.left.fmt === 'AC' ? asciiOf(left.padEnd(n)) : bytesOf(left.padEnd(n));
					const b = c.left.fmt === 'AC' ? asciiOf(right.padEnd(n)) : bytesOf(right.padEnd(n));
					cmp = compareBytes(a, b);
				}
			}
			return test(c.op, cmp);
		}
	}
}

function fitRecord(rec: string, len: number): string {
	return rec.length >= len ? rec.slice(0, len) : rec.padEnd(len, ' ');
}

export function runProgram(input: RunInput): RunResult {
	const { program } = input;
	const errors: string[] = [];
	const warnings: Warning[] = [];
	const notes: Warning[] = [];
	const warned = new Set<string>();
	const warnAt = (line: number | undefined) => (message: string) => {
		if (warned.has(message)) return;
		warned.add(message);
		warnings.push({ message, line });
	};

	// Static checks, stage by stage, as DFSORT makes them before reading data.
	const inLen = input.lrecl;
	checkFields(condFields(program.include ?? program.omit), inLen, program.include ? 'INCLUDE' : 'OMIT', errors);
	const afterInrec = program.inrec ? checkReformat(program.inrec, inLen, 'INREC', errors) : inLen;
	const where = program.inrec ? ' (after INREC)' : '';
	checkFields(program.keys, afterInrec, `${program.mode === 'merge' ? 'MERGE' : 'SORT'}${where}`, errors);
	if (program.sum && !program.sum.none) checkFields(program.sum.fields, afterInrec, `SUM${where}`, errors);
	const afterOutrec = program.outrec ? checkReformat(program.outrec, afterInrec, 'OUTREC', errors) : afterInrec;
	for (const o of program.outfil) {
		checkFields(condFields(o.include ?? o.omit), afterOutrec, `OUTFIL ${o.include ? 'INCLUDE' : 'OMIT'}`, errors);
		if (o.build) checkReformat(o.build, afterOutrec, `OUTFIL ${o.build.kind === 'build' ? 'BUILD' : 'OVERLAY'}`, errors);
	}
	if (afterInrec === 0 || afterOutrec === 0) errors.push('the reformatted record is empty');

	const result: RunResult = {
		status: [],
		outputs: [],
		lengths: { input: inLen, inrec: afterInrec, outrec: afterOutrec },
		errors: errors.map((message) => ({ message })),
		warnings,
		notes,
	};

	// SKIPREC, INCLUDE/OMIT and STOPAFT decide which records go in. These run
	// even when later checks fail, so the panel can still show the input.
	const records = input.records.map((r) => fitRecord(r, inLen));
	const kept: string[] = [];
	const filter = program.include ?? program.omit;
	const filterOk = !result.errors.some((e) => /^(INCLUDE|OMIT)/.test(e.message));
	records.forEach((rec, i) => {
		let status: RecordStatus = 'kept';
		if (i < program.skiprec) status = 'skipped';
		else if (filter && filterOk && evalCond(filter, rec) !== !!program.include) status = 'omitted';
		else if (program.stopaft !== undefined && kept.length >= program.stopaft) status = 'stopped';
		if (status === 'kept') kept.push(rec);
		result.status.push(status);
	});
	if (result.errors.length || program.errors.length || program.unsupported.length) return result;

	let data = kept;
	if (program.inrec) {
		const ctx: Context = { seq: 0, count: 0, warn: warnAt(program.inrec.line) };
		data = data.map((r) => fitRecord(reformat(r, program.inrec!, ctx)[0]!, afterInrec));
		result.inrec = { records: data, length: afterInrec };
	}

	if (program.mode === 'sort' || program.mode === 'merge') {
		const keyed = data.map((rec, i) => ({ rec, i, keys: program.keys.map<KeyValue>((k) => keyOf(slice(rec, k), k.fmt)) }));
		const compare = (a: (typeof keyed)[number], b: (typeof keyed)[number]) => {
			for (let k = 0; k < program.keys.length; k++) {
				const c = compareKeys(a.keys[k]!, b.keys[k]!);
				if (c !== 0) return program.keys[k]!.order === 'D' ? -c : c;
			}
			return 0;
		};
		if (program.mode === 'merge' && keyed.some((r, i) => i > 0 && compare(keyed[i - 1]!, r) > 0)) {
			warnAt(program.lines.sort)('the input is not in MERGE key order: DFSORT would stop (MERGE needs sorted input); shown sorted');
		}
		// Array sort is stable: equal keys keep their input order, like EQUALS.
		keyed.sort((a, b) => compare(a, b) || a.i - b.i);
		// Equal keys matter only when the records differ elsewhere (SUM fields are added, not kept).
		const sums = program.sum && !program.sum.none ? program.sum.fields : [];
		const rest = (rec: string) => sums.reduce((t, f) => t.slice(0, f.pos - 1) + ' '.repeat(f.len) + t.slice(f.pos - 1 + f.len), rec);
		const dupes = keyed.some((r, i) => i > 0 && compare(keyed[i - 1]!, r) === 0 && rest(keyed[i - 1]!.rec) !== rest(r.rec));
		if (dupes && program.equals !== true) {
			notes.push({
				message: program.sum
					? 'Some records have equal keys: without OPTION EQUALS, z/OS may keep a different one of each set'
					: 'Some records have equal keys: without OPTION EQUALS, z/OS may write them in a different order',
				line: program.lines.sort,
			});
		}
		if (program.sum) {
			const sum = program.sum;
			const out: string[] = [];
			let acc: (typeof keyed)[number] | null = null;
			for (const r of keyed) {
				if (!acc || compare(acc, r) !== 0) {
					if (acc) out.push(acc.rec);
					acc = { ...r };
					continue;
				}
				if (sum.none) continue;
				let next = acc.rec;
				let overflow = false;
				for (const f of sum.fields) {
					const a = numberOf(slice(next, f), f.fmt);
					const b = numberOf(slice(r.rec, f), f.fmt);
					if (a.invalid || b.invalid) {
						warnAt(sum.line)(`SUM field ${fieldText(f)} holds data that is ${a.invalid ?? b.invalid}: z/OS may stop with a data exception`);
					}
					const text = encodeNumber(a.value + b.value, f.fmt, f.len, program.zdPrint);
					if (text === null) {
						overflow = true;
						break;
					}
					next = next.slice(0, f.pos - 1) + text + next.slice(f.pos - 1 + f.len);
				}
				if (overflow) {
					warnAt(sum.line)('a SUM total overflows its field: DFSORT leaves those two records unsummed');
					out.push(acc.rec);
					acc = { ...r };
				} else acc.rec = next;
			}
			if (acc) out.push(acc.rec);
			data = out;
		} else data = keyed.map((r) => r.rec);
	} else if (program.sum) {
		warnAt(program.sum.line)('SUM is ignored when copying');
	}

	if (program.outrec) {
		const ctx: Context = { seq: 0, count: 0, warn: warnAt(program.outrec.line) };
		data = data.map((r) => fitRecord(reformat(r, program.outrec!, ctx)[0]!, afterOutrec));
	}

	result.outputs = writeOutputs(program.outfil, data, afterOutrec, input.sortout, warnAt, (n) => notes.push(n));
	return result;
}

function writeOutputs(
	outfils: Outfil[],
	data: string[],
	length: number,
	sortout: boolean,
	warnAt: (line: number | undefined) => (message: string) => void,
	note: (n: Warning) => void,
): Output[] {
	const outputs = new Map<string, Output>();
	const add = (name: string, records: string[]) => {
		const out = outputs.get(name) ?? { name, records: [], length: 0 };
		out.records.push(...records);
		out.length = Math.max(out.length, ...records.map((r) => r.length));
		outputs.set(name, out);
	};
	const named = new Set(outfils.flatMap((o) => o.names));
	if (outfils.length === 0 || (sortout && !named.has('SORTOUT'))) {
		outputs.set('SORTOUT', { name: 'SORTOUT', records: data, length });
	}
	const taken = new Set<number>();
	const selectedBy = outfils.map((o) => {
		const picked: number[] = [];
		data.forEach((rec, i) => {
			const n = i + 1;
			if (o.startrec !== undefined && n < o.startrec) return;
			if (o.endrec !== undefined && n > o.endrec) return;
			if (o.save) return;
			const cond = o.include ?? o.omit;
			if (cond && evalCond(cond, rec) !== !!o.include) return;
			picked.push(i);
		});
		if (!o.save) picked.forEach((i) => taken.add(i));
		return picked;
	});
	outfils.forEach((o, k) => {
		const picked = o.save ? data.map((_, i) => i).filter((i) => !taken.has(i)) : selectedBy[k]!;
		const ctx: Context = { seq: 0, count: picked.length, warn: warnAt(o.line) };
		const report = !!(o.header || o.trailer);
		const cc = report && !o.removecc;
		if (cc) {
			note({
				message: `${o.names.join(', ')}: column 1 holds the carriage-control character ('1' starts a page); REMOVECC leaves it out`,
				line: o.line,
			});
		}
		const lines = (items: BuildItem[] | undefined) =>
			items ? reformat('', { kind: 'build', items }, { ...ctx, seq: 0 }) : [];
		const header = lines(o.header).map((l, i) => (cc ? (i === 0 ? '1' : ' ') + l : l));
		const trailer = lines(o.trailer).map((l) => (cc ? ' ' + l : l));
		const body = (indexes: number[]) => {
			if (o.nodetail) return [];
			const recs: string[] = [];
			for (const i of indexes) {
				const made = o.build ? reformat(data[i]!, o.build, ctx) : [data[i]!];
				for (const m of made) recs.push(cc ? ' ' + m : m);
			}
			return recs;
		};
		if (o.split) {
			o.names.forEach((name, n) => {
				const mine = picked.filter((_, j) => j % o.names.length === n);
				add(name, [...header, ...body(mine), ...trailer]);
			});
		} else {
			const recs = [...header, ...body(picked), ...trailer];
			for (const name of o.names) add(name, recs);
		}
	});
	// Fixed-length output: every record is as long as the longest.
	return [...outputs.values()].map((o) => ({ ...o, records: o.records.map((r) => r.padEnd(o.length, ' ')) }));
}
