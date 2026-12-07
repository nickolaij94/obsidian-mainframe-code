import type { Warning } from '../preview/types';
import { bytesOf, hexBytes, unknownChar } from './ebcdic';
import { type Format, FORMATS, isNumeric, MAX_LENGTH, OTHER_FORMATS } from './fields';
import { type Node, nodeText, OperandError, parseOperands } from './operands';

/**
 * DFSORT control statements (z/OS DFSORT rules): splitting card images into
 * statements, then reading each statement's operands into a SortProgram.
 *
 * Three kinds of problem are kept apart:
 *  - errors: DFSORT itself would stop the step (no output);
 *  - unsupported: valid DFSORT the preview does not model (no output either:
 *    no output beats wrong output);
 *  - notes: harmless things worth saying.
 */

export interface FieldRef {
	pos: number;
	len: number;
	fmt: Format;
}

export interface SortKey extends FieldRef {
	order: 'A' | 'D';
}

export type CmpOp = 'EQ' | 'NE' | 'GT' | 'GE' | 'LT' | 'LE';

export type Const =
	| { t: 'bytes'; bytes: number[]; pad: number; text: string }
	| { t: 'num'; value: bigint; text: string };

export type Cond =
	| { t: 'all' }
	| { t: 'none' }
	| { t: 'and' | 'or'; a: Cond; b: Cond }
	| { t: 'cmp'; left: FieldRef; op: CmpOp; right: FieldRef | Const; text: string }
	/** Substring search: does the field contain the constant? */
	| { t: 'ss'; left: FieldRef; op: 'EQ' | 'NE'; bytes: number[]; text: string };

export interface Edit {
	fmt: Format;
	/** I and T are digits; anything else is printed (blank before the first significant digit). */
	mask: string;
	length?: number;
}

export type BuildItem =
	| { t: 'field'; pos: number; len?: number; tran?: 'LTOU' | 'UTOL'; edit?: Edit }
	| { t: 'bytes'; bytes: number[] }
	| { t: 'col'; col: number }
	| { t: 'seqnum'; len: number; fmt: 'ZD' | 'PD' | 'BI'; start: bigint; incr: bigint }
	| { t: 'newrec' }
	| { t: 'count'; edit: Edit };

export interface Reformat {
	kind: 'build' | 'overlay';
	items: BuildItem[];
	line: number;
}

export interface Outfil {
	names: string[];
	include?: Cond;
	omit?: Cond;
	save: boolean;
	split: boolean;
	build?: Reformat;
	header?: BuildItem[];
	trailer?: BuildItem[];
	removecc: boolean;
	nodetail: boolean;
	startrec?: number;
	endrec?: number;
	line: number;
}

export interface SortProgram {
	mode?: 'sort' | 'merge' | 'copy';
	keys: SortKey[];
	equals?: boolean;
	skiprec: number;
	stopaft?: number;
	include?: Cond;
	omit?: Cond;
	inrec?: Reformat;
	outrec?: Reformat;
	sum?: { none: true; line: number } | { none: false; fields: FieldRef[]; line: number };
	outfil: Outfil[];
	/** ZDPRINT (IBM default YES): positive ZD sums get an F sign. */
	zdPrint: boolean;
	errors: Warning[];
	unsupported: Warning[];
	notes: Warning[];
	/** Line of each part, for messages. */
	lines: { sort?: number; filter?: number };
}

/** One card image of the control statements, with its 1-based line in the note's block. */
export interface CardLine {
	text: string;
	line: number;
}

export interface Statement {
	op: string;
	operands: string;
	line: number;
}

const OPERATIONS = new Set([
	'SORT',
	'MERGE',
	'OPTION',
	'INCLUDE',
	'OMIT',
	'INREC',
	'OUTREC',
	'SUM',
	'OUTFIL',
	'RECORD',
	'END',
	'ALTSEQ',
	'MODS',
	'DEBUG',
	'JOINKEYS',
	'JOIN',
	'REFORMAT',
]);

/** The non-blank run at `from`, blanks inside quotes included. */
function takeRun(s: string, from: number): { run: string; end: number } {
	let i = from;
	let quoted = false;
	while (i < s.length) {
		const ch = s[i]!;
		if (ch === "'") quoted = !quoted;
		else if (ch === ' ' && !quoted) break;
		i++;
	}
	return { run: s.slice(from, i), end: i };
}

const skipBlanks = (s: string, i: number) => {
	while (s[i] === ' ') i++;
	return i;
};

/**
 * Card images to statements. Columns 1-71 hold the statement (72-80 are
 * ignored); column 1 holds a label or `*` for a comment line; operands end
 * at the first blank; a trailing comma continues them on the next line.
 */
export function splitStatements(cards: CardLine[], errors: Warning[], notes: Warning[] = []): Statement[] {
	const out: Statement[] = [];
	let current: Statement | null = null;
	for (const card of cards) {
		const full = card.text.replace(/\t/g, ' ');
		const text = full.slice(0, 71);
		// Columns 73-80 may hold sequence numbers; text in column 72 or past 80 was meant as statement text.
		if (full.length > 80 || (full[71] ?? ' ') !== ' ') {
			notes.push({ message: 'DFSORT reads only columns 1-71: the rest of this line is ignored', line: card.line });
		}
		if (text.startsWith('*')) continue;
		if (!text.trim()) {
			if (current) {
				errors.push({ message: `${current.op} continues after a comma, but this line is blank`, line: card.line });
				current = null;
			}
			continue;
		}
		if (current) {
			const r = takeRun(text, skipBlanks(text, 0));
			current.operands += r.run;
			if (!r.run.endsWith(',')) current = null;
			continue;
		}
		let i = 0;
		if (text[0] !== ' ') {
			const label = takeRun(text, 0);
			const word = label.run.toUpperCase();
			const next = takeRun(text, skipBlanks(text, label.end)).run.toUpperCase();
			if (OPERATIONS.has(word) && !OPERATIONS.has(next)) {
				errors.push({
					message: `${word} starts in column 1, so DFSORT reads it as a label: start statements in column 2 or later`,
					line: card.line,
				});
				continue;
			}
			i = label.end;
		}
		const op = takeRun(text, skipBlanks(text, i));
		if (!op.run) continue;
		const operands = takeRun(text, skipBlanks(text, op.end));
		const statement: Statement = { op: op.run.toUpperCase(), operands: operands.run, line: card.line };
		if (statement.op === 'END') break;
		out.push(statement);
		if (operands.run.endsWith(',')) current = statement;
	}
	if (current) errors.push({ message: `${current.op} ends with a comma but has no continuation line`, line: current.line });
	return out;
}

class StatementError extends Error {}

const fail = (message: string): never => {
	throw new StatementError(message);
};

function asNumber(n: Node | undefined, what: string): number {
	if (n?.t !== 'num' || !Number.isInteger(n.v)) return fail(`${what}: expected a number, found ${n ? nodeText(n) : 'nothing'}`);
	return n.v;
}

function asFormat(word: string, unsupported: (m: string) => void): Format {
	if (FORMATS.has(word)) return word as Format;
	if (OTHER_FORMATS.test(word)) {
		unsupported(`format ${word} is not supported by the preview`);
		return 'CH';
	}
	return fail(`unknown format ${word}`);
}

const isFormatWord = (n: Node | undefined) => n?.t === 'word' && (FORMATS.has(n.v) || OTHER_FORMATS.test(n.v));

function checkField(f: FieldRef) {
	if (f.pos < 1) fail(`position ${f.pos} must be 1 or more`);
	if (f.len < 1) fail(`length ${f.len} must be 1 or more`);
	if (f.len > MAX_LENGTH[f.fmt]) fail(`${f.fmt} fields can be at most ${MAX_LENGTH[f.fmt]} bytes, not ${f.len}`);
}

/** Positional operands of one statement and its KEY=value operands. */
function operandsOf(nodes: Node[]): { kv: Map<string, Node>; words: string[] } {
	const kv = new Map<string, Node>();
	const words: string[] = [];
	for (const n of nodes) {
		if (n.t === 'kv') {
			if (kv.has(n.key)) fail(`${n.key} given twice`);
			kv.set(n.key, n.value);
		} else if (n.t === 'word') words.push(n.v);
		else fail(`unexpected ${nodeText(n)}`);
	}
	return { kv, words };
}

const itemsOf = (n: Node): Node[] => (n.t === 'list' ? n.items : [n]);

function parseKeys(value: Node, defaultFormat: Format | undefined, unsupported: (m: string) => void): SortKey[] | 'copy' {
	if (value.t === 'word' && value.v === 'COPY') return 'copy';
	const items = itemsOf(value);
	const keys: SortKey[] = [];
	let i = 0;
	while (i < items.length) {
		const pos = asNumber(items[i], 'key position');
		const len = asNumber(items[i + 1], 'key length');
		i += 2;
		let fmt = defaultFormat;
		if (isFormatWord(items[i])) {
			fmt = asFormat((items[i] as { v: string }).v, unsupported);
			i++;
		}
		if (!fmt) fail(`key ${pos},${len} has no format: add one, such as CH, or give FORMAT=`);
		const order = items[i];
		if (order?.t !== 'word' || (order.v !== 'A' && order.v !== 'D')) {
			if (order?.t === 'word' && order.v === 'E') unsupported('order E (user exit) is not supported');
			else fail(`key ${pos},${len}: expected A or D after the format`);
		}
		i++;
		const key: SortKey = { pos, len, fmt: fmt!, order: order?.t === 'word' && order.v === 'D' ? 'D' : 'A' };
		checkField(key);
		keys.push(key);
	}
	if (keys.length === 0) fail('FIELDS needs at least one key');
	return keys;
}

const OPS = new Set(['EQ', 'NE', 'GT', 'GE', 'LT', 'LE']);

function charConst(n: Extract<Node, { t: 'str' }>, notes: (m: string) => void): Const {
	if (n.fmt === 'X') {
		const bytes = hexBytes(n.text);
		if (!bytes) fail(`X'${n.text}' needs an even number of hex digits`);
		return { t: 'bytes', bytes: bytes!, pad: 0x00, text: nodeText(n) };
	}
	const odd = unknownChar(n.text);
	if (odd) notes(`'${odd}' has no EBCDIC 037 byte here: compared as X'3F'`);
	return { t: 'bytes', bytes: bytesOf(n.text), pad: 0x40, text: nodeText(n) };
}

/** INCLUDE/OMIT COND=(…) logic: comparisons joined by AND/OR, with parentheses. */
function parseCond(value: Node, defaultFormat: Format | undefined, unsupported: (m: string) => void, notes: (m: string) => void): Cond {
	if (value.t === 'word' && value.v === 'ALL') return { t: 'all' };
	if (value.t === 'word' && value.v === 'NONE') return { t: 'none' };
	const items = itemsOf(value);
	let i = 0;
	const peekLogic = (): 'and' | 'or' | null => {
		const n = items[i];
		if (n?.t === 'word' && (n.v === 'AND' || n.v === 'OR')) return n.v === 'AND' ? 'and' : 'or';
		if (n?.t === 'op' && (n.v === '&' || n.v === '|')) return n.v === '&' ? 'and' : 'or';
		return null;
	};
	const field = (what: string): FieldRef & { explicit: boolean } => {
		const pos = asNumber(items[i], `${what} position`);
		const len = asNumber(items[i + 1], `${what} length`);
		i += 2;
		let fmt = defaultFormat;
		let explicit = false;
		const f = items[i];
		if (f?.t === 'word' && (isFormatWord(f) || f.v === 'SS')) {
			if (f.v === 'SS') return { pos, len, fmt: 'CH', explicit: true, ss: true } as FieldRef & { explicit: boolean };
			fmt = asFormat(f.v, unsupported);
			explicit = true;
			i++;
		}
		if (!fmt) fail(`field ${pos},${len} has no format: add one, such as CH, or give FORMAT=`);
		return { pos, len, fmt: fmt!, explicit };
	};
	const comparison = (): Cond => {
		const start = i;
		const left = field('field');
		if ((left as { ss?: boolean }).ss) {
			i++;
			const op = items[i];
			if (op?.t !== 'word' || (op.v !== 'EQ' && op.v !== 'NE')) fail('SS (substring search) takes EQ or NE');
			i++;
			const c = items[i];
			if (c?.t !== 'str') fail('SS needs a C\'…\' or X\'…\' constant');
			i++;
			const k = charConst(c as Extract<Node, { t: 'str' }>, notes);
			checkField(left);
			return {
				t: 'ss',
				left: { pos: left.pos, len: left.len, fmt: 'CH' },
				op: (op as { v: 'EQ' | 'NE' }).v,
				bytes: (k as { bytes: number[] }).bytes,
				text: items.slice(start, i).map(nodeText).join(','),
			};
		}
		const op = items[i];
		if (op?.t !== 'word' || !OPS.has(op.v)) fail(`expected EQ, NE, GT, GE, LT or LE, found ${op ? nodeText(op) : 'nothing'}`);
		i++;
		const r = items[i];
		let right: FieldRef | Const;
		if (r?.t === 'str') {
			right = charConst(r, notes);
			i++;
			if (isNumeric(left.fmt) && !(left.fmt === 'BI' && r.fmt === 'X'))
				fail(`${left.fmt} field ${left.pos},${left.len} compares with a number, not ${nodeText(r)}`);
		} else if (r?.t === 'num' && items[i + 1]?.t === 'num') {
			right = field('second field');
			if (isNumeric(left.fmt) !== isNumeric(right.fmt)) fail('a numeric field and a character field cannot be compared');
			checkField(right);
		} else if (r?.t === 'num') {
			right = { t: 'num', value: BigInt(r.text), text: r.text };
			i++;
			if (!isNumeric(left.fmt)) fail(`${left.fmt} field ${left.pos},${left.len} compares with C'…' or X'…', not a number`);
		} else return fail(`expected a constant or a field after ${(op as { v: string }).v}`);
		checkField(left);
		return {
			t: 'cmp',
			left: { pos: left.pos, len: left.len, fmt: left.fmt },
			op: (op as { v: CmpOp }).v,
			right: 't' in right ? right : { pos: right.pos, len: right.len, fmt: right.fmt },
			text: items.slice(start, i).map(nodeText).join(','),
		};
	};
	const primary = (): Cond => {
		const n = items[i];
		if (n?.t === 'list') {
			i++;
			return parseCond(n, defaultFormat, unsupported, notes);
		}
		return comparison();
	};
	// AND binds tighter than OR.
	const and = (): Cond => {
		let left = primary();
		while (peekLogic() === 'and') {
			i++;
			left = { t: 'and', a: left, b: primary() };
		}
		return left;
	};
	let cond = and();
	while (peekLogic() === 'or') {
		i++;
		cond = { t: 'or', a: cond, b: and() };
	}
	if (i < items.length) fail(`unexpected ${nodeText(items[i]!)}: expected AND or OR`);
	return cond;
}

type BuildContext = 'inrec' | 'outrec' | 'outfil' | 'header' | 'trailer';

function parseEdit(fmt: Format | undefined, mods: Map<string, Node>, unsupported: (m: string) => void, mask?: string): Edit | undefined {
	const edit = mods.get('EDIT');
	if (mods.has('SIGNS')) unsupported('SIGNS= is not supported by the preview');
	if (mods.has('TO')) unsupported('TO= conversions are not supported by the preview');
	if (!edit && !mask) return undefined;
	if (!fmt) return fail('an edit needs the field format, such as 1,5,ZD,EDIT=(…)');
	let pattern = mask ?? '';
	if (edit) {
		if (edit.t !== 'str') return fail('EDIT=(…) needs a pattern');
		pattern = edit.text;
		if (!/[IT]/.test(pattern)) fail(`EDIT=(${pattern}) has no I or T digit`);
	}
	const length = mods.get('LENGTH');
	return { fmt, mask: pattern, length: length ? asNumber(length, 'LENGTH') : undefined };
}

function maskFor(word: string, unsupported: (m: string) => void): string | undefined {
	// M11: every digit shown, leading zeros kept. Its digit count comes from the field.
	if (word === 'M11') return 'M11';
	unsupported(`edit mask ${word} is not supported by the preview (M11 and EDIT=(…) are)`);
	return undefined;
}

function parseBuild(value: Node, ctx: BuildContext, unsupported: (m: string) => void, notes: (m: string) => void): BuildItem[] {
	const items = itemsOf(value);
	const out: BuildItem[] = [];
	let i = 0;
	while (i < items.length) {
		const n = items[i]!;
		i++;
		if (n.t === 'col') {
			if (n.v < 1) fail(`column ${n.v}: must be 1 or more`);
			out.push({ t: 'col', col: n.v });
			continue;
		}
		if (n.t === 'op' && n.v === '/') {
			if (ctx === 'inrec' || ctx === 'outrec') fail('/ (new record) is only allowed in OUTFIL');
			out.push({ t: 'newrec' });
			continue;
		}
		if (n.t === 'str') {
			if (n.fmt === '' && ctx !== 'header' && ctx !== 'trailer') fail(`write C'${n.text}' for a constant here`);
			if (n.repeat < 1) fail(`repeat count ${n.repeat}: must be 1 or more`);
			let bytes: number[];
			if (n.fmt === 'X') {
				const b = hexBytes(n.text);
				if (!b) return fail(`X'${n.text}' needs an even number of hex digits`);
				bytes = b;
			} else {
				const odd = unknownChar(n.text);
				if (odd) notes(`'${odd}' has no EBCDIC 037 byte here: written as X'3F'`);
				bytes = bytesOf(n.text);
			}
			const all: number[] = [];
			for (let r = 0; r < n.repeat; r++) all.push(...bytes);
			out.push({ t: 'bytes', bytes: all });
			continue;
		}
		if (n.t === 'word') {
			const blanks = /^(\d*)([XZ])$/.exec(n.v);
			if (blanks) {
				const count = blanks[1] ? Number(blanks[1]) : 1;
				if (count < 1) fail(`${n.v}: count must be 1 or more`);
				out.push({ t: 'bytes', bytes: new Array<number>(count).fill(blanks[2] === 'X' ? 0x40 : 0x00) });
				continue;
			}
			if (n.v === 'SEQNUM') {
				const len = asNumber(items[i], 'SEQNUM length');
				const f = items[i + 1];
				i += 2;
				if (f?.t !== 'word' || !['ZD', 'PD', 'BI'].includes(f.v)) {
					if (f?.t === 'word') unsupported(`SEQNUM format ${f.v} is not supported by the preview`);
					else fail('SEQNUM needs a length and a format, such as SEQNUM,5,ZD');
				}
				let start = 1n;
				let incr = 1n;
				while (items[i]?.t === 'kv') {
					const kv = items[i] as Extract<Node, { t: 'kv' }>;
					if (kv.key === 'START') start = BigInt(asNumber(kv.value, 'START'));
					else if (kv.key === 'INCR') incr = BigInt(asNumber(kv.value, 'INCR'));
					else if (kv.key === 'RESTART') unsupported('SEQNUM RESTART= is not supported by the preview');
					else break;
					i++;
				}
				if (len < 1 || len > 16) fail(`SEQNUM length ${len}: must be 1 to 16`);
				out.push({ t: 'seqnum', len, fmt: (f as { v: 'ZD' | 'PD' | 'BI' }).v ?? 'ZD', start, incr });
				continue;
			}
			if (n.v === 'COUNT' && ctx === 'trailer') {
				// DFSORT's default: eight characters, leading zeros as blanks.
				out.push({ t: 'count', edit: { fmt: 'ZD', mask: 'IIIIIIIT' } });
				continue;
			}
			unsupported(`${n.v} is not supported by the preview`);
			continue;
		}
		if (n.t === 'kv' && n.key === 'COUNT' && ctx === 'trailer') {
			const mods = new Map<string, Node>();
			let mask: string | undefined;
			for (const m of itemsOf(n.value)) {
				if (m.t === 'kv') mods.set(m.key, m.value);
				else if (m.t === 'word' && /^M\d+$/.test(m.v)) mask = maskFor(m.v, unsupported);
				else fail(`unexpected ${nodeText(m)} in COUNT=`);
			}
			const edit = parseEdit('ZD', mods, unsupported, mask) ?? { fmt: 'ZD' as Format, mask: 'IIIIIIIT' };
			out.push({ t: 'count', edit });
			continue;
		}
		if (n.t === 'num') {
			if (ctx === 'header' || ctx === 'trailer') fail(`record fields such as ${n.v},… are not allowed in HEADER1 or TRAILER1`);
			const pos = n.v;
			if (pos < 1) fail(`position ${pos} must be 1 or more`);
			let len: number | undefined;
			if (items[i]?.t === 'num') {
				len = asNumber(items[i], 'length');
				if (len < 1) fail(`length ${len} must be 1 or more`);
				i++;
			}
			let fmt: Format | undefined;
			let mask: string | undefined;
			let tran: 'LTOU' | 'UTOL' | undefined;
			const mods = new Map<string, Node>();
			for (;;) {
				const m = items[i];
				if (isFormatWord(m)) fmt = asFormat((m as { v: string }).v, unsupported);
				else if (m?.t === 'word' && /^M\d+$/.test(m.v)) mask = maskFor(m.v, unsupported);
				else if (m?.t === 'kv' && m.key === 'TRAN') {
					const v = m.value.t === 'word' ? m.value.v : '';
					if (v === 'LTOU' || v === 'UTOL') tran = v;
					else unsupported(`TRAN=${nodeText(m.value)} is not supported by the preview`);
				} else if (m?.t === 'kv' && ['EDIT', 'SIGNS', 'LENGTH', 'TO'].includes(m.key)) mods.set(m.key, m.value);
				else break;
				i++;
			}
			const edit = parseEdit(fmt, mods, unsupported, mask);
			if (fmt && !edit && !mods.has('TO')) unsupported(`${pos},${len ?? ''},${fmt} without an edit is not supported by the preview`);
			if (len === undefined && (fmt || tran)) fail(`${pos}: a field with a format or TRAN= needs a length`);
			if (edit && len !== undefined) checkField({ pos, len, fmt: edit.fmt });
			out.push({ t: 'field', pos, len, tran, edit });
			continue;
		}
		if (n.t === 'kv') {
			unsupported(`${n.key}= is not supported by the preview`);
			continue;
		}
		fail(`unexpected ${nodeText(n)}`);
	}
	if (out.length === 0) fail('nothing to build');
	return out;
}

export function parseProgram(cards: CardLine[]): SortProgram {
	const program: SortProgram = {
		keys: [],
		skiprec: 0,
		outfil: [],
		zdPrint: true,
		errors: [],
		unsupported: [],
		notes: [],
		lines: {},
	};
	const statements = splitStatements(cards, program.errors, program.notes);
	let copyOption = false;
	for (const st of statements) {
		const unsupported = (message: string) => program.unsupported.push({ message, line: st.line });
		const notes = (message: string) => program.notes.push({ message, line: st.line });
		try {
			let nodes: Node[];
			try {
				nodes = parseOperands(st.operands);
			} catch (e) {
				if (e instanceof OperandError) return fail(`${st.op}: ${e.message}`);
				throw e;
			}
			switch (st.op) {
				case 'SORT':
				case 'MERGE': {
					if (program.mode && program.mode !== 'copy') fail('only one SORT or MERGE statement is allowed');
					const { kv, words } = operandsOf(nodes);
					let defaultFormat: Format | undefined;
					const format = kv.get('FORMAT');
					if (format) defaultFormat = asFormat(format.t === 'word' ? format.v : nodeText(format), unsupported);
					const fields = kv.get('FIELDS');
					if (!fields) fail(`${st.op} needs FIELDS=`);
					const keys = parseKeys(fields!, defaultFormat, unsupported);
					program.lines.sort = st.line;
					if (keys === 'copy') program.mode = 'copy';
					else {
						program.mode = st.op === 'SORT' ? 'sort' : 'merge';
						program.keys = keys;
					}
					for (const w of words) {
						if (w === 'EQUALS') program.equals = true;
						else if (w === 'NOEQUALS') program.equals = false;
						else notes(`${st.op} ${w} is ignored by the preview`);
					}
					const skip = kv.get('SKIPREC');
					if (skip) program.skiprec = asNumber(skip, 'SKIPREC');
					const stop = kv.get('STOPAFT');
					if (stop) program.stopaft = asNumber(stop, 'STOPAFT');
					for (const k of kv.keys())
						if (!['FIELDS', 'FORMAT', 'SKIPREC', 'STOPAFT', 'FILSZ', 'SIZE', 'CKPT'].includes(k)) notes(`${st.op} ${k}= is ignored by the preview`);
					break;
				}
				case 'OPTION': {
					const { kv, words } = operandsOf(nodes);
					for (const w of words) {
						if (w === 'COPY') copyOption = true;
						else if (w === 'EQUALS') program.equals = true;
						else if (w === 'NOEQUALS') program.equals = false;
						else if (w === 'ZDPRINT') program.zdPrint = true;
						else if (w === 'NZDPRINT') program.zdPrint = false;
					}
					const skip = kv.get('SKIPREC');
					if (skip) program.skiprec = asNumber(skip, 'SKIPREC');
					const stop = kv.get('STOPAFT');
					if (stop) program.stopaft = asNumber(stop, 'STOPAFT');
					break;
				}
				case 'INCLUDE':
				case 'OMIT': {
					if (program.include || program.omit) fail('only one INCLUDE or OMIT statement is allowed');
					const { kv } = operandsOf(nodes);
					const format = kv.get('FORMAT');
					const defaultFormat = format ? asFormat(format.t === 'word' ? format.v : nodeText(format), unsupported) : undefined;
					const cond = kv.get('COND');
					if (!cond) fail(`${st.op} needs COND=`);
					const parsed = parseCond(cond!, defaultFormat, unsupported, notes);
					if (st.op === 'INCLUDE') program.include = parsed;
					else program.omit = parsed;
					program.lines.filter = st.line;
					break;
				}
				case 'INREC':
				case 'OUTREC': {
					const key = st.op === 'INREC' ? 'inrec' : 'outrec';
					if (program[key]) fail(`only one ${st.op} statement is allowed`);
					// OUTREC (1,10,…) without a keyword is the old FIELDS form.
					const list = nodes.length === 1 && nodes[0]!.t === 'list' ? nodes[0]! : null;
					const { kv } = list ? { kv: new Map([['FIELDS', list]]) } : operandsOf(nodes);
					const build = kv.get('BUILD') ?? kv.get('FIELDS');
					const overlay = kv.get('OVERLAY');
					for (const k of kv.keys()) if (!['BUILD', 'FIELDS', 'OVERLAY'].includes(k)) unsupported(`${st.op} ${k}= is not supported by the preview`);
					if (build && overlay) fail(`${st.op}: give BUILD or OVERLAY, not both`);
					if (!build && !overlay) {
						if (kv.size === 0) fail(`${st.op} needs BUILD=, FIELDS= or OVERLAY=`);
						break;
					}
					program[key] = {
						kind: build ? 'build' : 'overlay',
						items: parseBuild((build ?? overlay)!, key, unsupported, notes),
						line: st.line,
					};
					break;
				}
				case 'SUM': {
					if (program.sum) fail('only one SUM statement is allowed');
					const { kv } = operandsOf(nodes);
					const fields = kv.get('FIELDS');
					if (!fields) fail('SUM needs FIELDS=');
					if (fields!.t === 'word' && fields!.v === 'NONE') {
						program.sum = { none: true, line: st.line };
						break;
					}
					const format = kv.get('FORMAT');
					const defaultFormat = format ? asFormat(format.t === 'word' ? format.v : nodeText(format), unsupported) : undefined;
					const items = itemsOf(fields!);
					const sums: FieldRef[] = [];
					let i = 0;
					while (i < items.length) {
						const pos = asNumber(items[i], 'SUM position');
						const len = asNumber(items[i + 1], 'SUM length');
						i += 2;
						let fmt = defaultFormat;
						if (isFormatWord(items[i])) {
							fmt = asFormat((items[i] as { v: string }).v, unsupported);
							i++;
						}
						if (!fmt) fail(`SUM field ${pos},${len} has no format: add one, such as ZD, or give FORMAT=`);
						if (!['ZD', 'PD', 'BI', 'FI', 'FS', 'CSF'].includes(fmt!)) fail(`SUM cannot total ${fmt} fields`);
						const f = { pos, len, fmt: fmt! };
						checkField(f);
						sums.push(f);
					}
					program.sum = { none: false, fields: sums, line: st.line };
					break;
				}
				case 'OUTFIL':
					program.outfil.push(parseOutfil(nodes, st.line, unsupported, notes));
					break;
				case 'RECORD': {
					const { kv } = operandsOf(nodes);
					const type = kv.get('TYPE');
					if (type?.t === 'word' && type.v.startsWith('V')) unsupported('variable-length records (RECORD TYPE=V) are not supported by the preview');
					break;
				}
				case 'DEBUG':
				case 'MODS':
					notes(`${st.op} is ignored by the preview`);
					break;
				case 'ALTSEQ':
				case 'JOINKEYS':
				case 'JOIN':
				case 'REFORMAT':
					unsupported(`${st.op} is not supported by the preview`);
					break;
				default:
					fail(`unknown statement ${st.op}`);
			}
		} catch (e) {
			if (e instanceof StatementError) program.errors.push({ message: e.message, line: st.line });
			else throw e;
		}
	}
	if (copyOption) {
		if (program.mode === 'sort' || program.mode === 'merge') program.notes.push({ message: 'OPTION COPY overrides the SORT/MERGE fields' });
		program.mode = 'copy';
		program.keys = [];
	}
	if (!program.mode && program.errors.length === 0) {
		program.errors.push({ message: 'no SORT, MERGE or OPTION COPY statement: DFSORT needs one' });
	}
	return program;
}

function parseOutfil(nodes: Node[], line: number, unsupported: (m: string) => void, notes: (m: string) => void): Outfil {
	const { kv, words } = operandsOf(nodes);
	const outfil: Outfil = { names: [], save: false, split: false, removecc: false, nodetail: false, line };
	for (const w of words) {
		if (w === 'SAVE') outfil.save = true;
		else if (w === 'REMOVECC') outfil.removecc = true;
		else if (w === 'NODETAIL') outfil.nodetail = true;
		else if (w === 'SPLIT') outfil.split = true;
		else unsupported(`OUTFIL ${w} is not supported by the preview`);
	}
	for (const [key, value] of kv) {
		switch (key) {
			case 'FNAMES':
				outfil.names = itemsOf(value).map((n) => {
					if (n.t !== 'word') fail(`FNAMES: ${nodeText(n)} is not a ddname`);
					return (n as { v: string }).v;
				});
				break;
			case 'FILES':
				outfil.names = itemsOf(value).map((n) => {
					const v = n.t === 'num' ? String(n.v) : n.t === 'word' ? n.v : fail(`FILES: ${nodeText(n)} is not a file id`);
					return `SORTOF${v}`;
				});
				break;
			case 'INCLUDE':
			case 'OMIT': {
				if (outfil.include || outfil.omit) fail('OUTFIL takes one INCLUDE= or OMIT=');
				const cond = parseCond(value, undefined, unsupported, notes);
				if (key === 'INCLUDE') outfil.include = cond;
				else outfil.omit = cond;
				break;
			}
			case 'BUILD':
			case 'OUTREC':
			case 'OVERLAY':
				if (outfil.build) fail('OUTFIL: give BUILD or OVERLAY once');
				outfil.build = { kind: key === 'OVERLAY' ? 'overlay' : 'build', items: parseBuild(value, 'outfil', unsupported, notes), line };
				break;
			case 'HEADER1':
				outfil.header = parseBuild(value, 'header', unsupported, notes);
				break;
			case 'TRAILER1':
				outfil.trailer = parseBuild(value, 'trailer', unsupported, notes);
				break;
			case 'STARTREC':
				outfil.startrec = asNumber(value, 'STARTREC');
				break;
			case 'ENDREC':
				outfil.endrec = asNumber(value, 'ENDREC');
				break;
			default:
				unsupported(`OUTFIL ${key}= is not supported by the preview`);
		}
	}
	if (outfil.names.length === 0) outfil.names = ['SORTOUT'];
	return outfil;
}

/** Every field a condition reads. */
export function condFields(c: Cond | undefined): FieldRef[] {
	if (!c) return [];
	switch (c.t) {
		case 'and':
		case 'or':
			return [...condFields(c.a), ...condFields(c.b)];
		case 'cmp':
			return 't' in c.right ? [c.left] : [c.left, c.right];
		case 'ss':
			return [c.left];
		default:
			return [];
	}
}
