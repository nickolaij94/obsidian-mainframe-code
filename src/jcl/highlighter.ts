import type { AreaRange } from '../cobol/areas';
import type { LineHighlighter, LineResult } from '../highlight';

/**
 * JCL highlighter. Stateful across the lines of a block because of:
 *  - in-stream data after `DD *` / `DD DATA`, until `/*` or the DLM= delimiter
 *    (`DD *` data also ends at the next `//` statement);
 *  - operands continued on the next line after a trailing comma;
 *  - quoted strings continued on the next line.
 *
 * Columns (1-based): 1-2 `//`, 3-10 name, operation and operands up to 71,
 * 72 continuation character, 73-80 sequence numbers. In-stream data lines
 * are plain 80-byte records, so they get no column areas.
 *
 * Token classes (styles.css): mfc-t-slashes, -name, -op, -param, -string,
 * -number, -symbol, -atom, -punct, -comment, -delim, -data, -plain.
 */

const OPERATIONS = new Set([
	'JOB', 'EXEC', 'DD', 'PROC', 'PEND', 'INCLUDE', 'SET', 'IF', 'THEN', 'ELSE', 'ENDIF',
	'JCLLIB', 'OUTPUT', 'CNTL', 'ENDCNTL', 'EXPORT', 'XMIT', 'COMMAND', 'SCHEDULE', 'NOTIFY',
]);

/** Operations whose operand field is always empty, so anything after them is a comment. */
const NO_OPERANDS = new Set(['ELSE', 'ENDIF', 'PEND', 'ENDCNTL']);

/** Common fixed operand values. */
const VALUES = new Set([
	'SHR', 'OLD', 'NEW', 'MOD', 'CATLG', 'UNCATLG', 'DELETE', 'KEEP', 'PASS',
	'TRK', 'CYL', 'RLSE', 'CONTIG', 'MXIG', 'ALX', 'ROUND',
	'YES', 'NO', 'DUMMY', 'HOLD', 'NULLFILE',
	'FB', 'VB', 'F', 'V', 'U', 'FBA', 'VBA', 'FBS', 'VBS',
	'PS', 'PO', 'PDS', 'LIBRARY', 'KSDS', 'ESDS', 'RRDS',
	'AND', 'OR', 'NOT', 'EQ', 'NE', 'GT', 'LT', 'GE', 'LE',
	'RC', 'ABEND', 'ABENDCC', 'RUN', 'TRUE', 'FALSE', 'EVEN', 'ONLY',
]);

const OPERAND_END = 71; // index of column 72
const SEQ_START = 72; // index of column 73

interface PendingData {
	/** 'star' = DD * (ends at // too), 'data' = DD DATA (ends only at the delimiter). */
	kind: 'star' | 'data';
	dlm: string;
}

export class JclHighlighter implements LineHighlighter {
	readonly stateful = true;

	private inData = false;
	private data: PendingData = { kind: 'star', dlm: '/*' };
	/** A DD * / DD DATA statement is in progress; data starts once it ends. */
	private pending: PendingData | null = null;
	/** The previous line ended with a comma: this line continues the operands. */
	private continuing = false;
	/** The previous line left a quoted string open. */
	private inString = false;
	/** Operation of the statement in progress. */
	private op = '';

	line(text: string): LineResult {
		if (this.inData) {
			const result = this.dataLine(text);
			if (result) return result;
			// `//` ended DD * data: fall through and read it as a statement.
		}
		const segments: AreaRange[] = [];

		if (text.startsWith('//*')) {
			push(segments, 0, Math.min(text.length, OPERAND_END), 'mfc-t-comment');
		} else if (text.startsWith('/*')) {
			this.delimiterOrJes2(text, segments);
		} else if (text.startsWith('//')) {
			this.statement(text, segments);
		} else {
			// Not JCL: the system treats such lines as in-stream data (an implied SYSIN DD *).
			return { segments: dataSegments(text), lineClasses: ['mfc-line-data'] };
		}

		if (text.length > OPERAND_END && text.charAt(OPERAND_END) !== ' ') {
			push(segments, OPERAND_END, OPERAND_END + 1, 'mfc-ind mfc-ind-continuation');
		}
		if (text.length > SEQ_START) push(segments, SEQ_START, text.length, 'mfc-id');
		return { segments: segments.sort((a, b) => a.from - b.from), lineClasses: [] };
	}

	/** A line inside in-stream data, or null if it ends the data and must be read as JCL. */
	private dataLine(text: string): LineResult | null {
		const { kind, dlm } = this.data;
		if (text.startsWith(dlm)) {
			this.inData = false;
			const segments: AreaRange[] = [];
			push(segments, 0, dlm.length, 'mfc-t-delim');
			if (dlm === '/*' && text.length > 2) push(segments, 2, Math.min(text.length, OPERAND_END), 'mfc-t-comment');
			return { segments, lineClasses: [] };
		}
		if (kind === 'star' && text.startsWith('//')) {
			this.inData = false;
			return null;
		}
		return { segments: dataSegments(text), lineClasses: ['mfc-line-data'] };
	}

	/** `/*` delimiter (rest is a comment) or a JES2 control statement such as `/*JOBPARM`. */
	private delimiterOrJes2(text: string, segments: AreaRange[]) {
		push(segments, 0, 2, 'mfc-t-delim');
		const word = /^[A-Z$#@]+/i.exec(text.slice(2));
		if (word) {
			push(segments, 2, 2 + word[0].length, 'mfc-t-op');
			this.operands(text, skipSpaces(text, 2 + word[0].length), segments, false);
		} else if (text.length > 2) {
			push(segments, 2, Math.min(text.length, OPERAND_END), 'mfc-t-comment');
		}
		this.continuing = false;
		this.inString = false;
	}

	/** A `//` statement: name, operation, operands, comment. */
	private statement(text: string, segments: AreaRange[]) {
		const body = text.slice(0, OPERAND_END);
		push(segments, 0, 2, 'mfc-t-slashes');
		let pos = 2;

		if (this.continuing || this.inString) {
			// Continuation line: operands carry on after the leading spaces.
			pos = skipSpaces(body, pos);
		} else {
			if (pos < body.length && body.charAt(pos) !== ' ') {
				const name = /^\S+/.exec(body.slice(pos));
				if (name) {
					push(segments, pos, pos + name[0].length, 'mfc-t-name');
					pos += name[0].length;
				}
			}
			pos = skipSpaces(body, pos);
			const opMatch = /^[A-Z]+/i.exec(body.slice(pos));
			this.op = '';
			if (opMatch) {
				const op = opMatch[0].toUpperCase();
				if (OPERATIONS.has(op)) {
					this.op = op;
					push(segments, pos, pos + opMatch[0].length, 'mfc-t-op');
					pos += opMatch[0].length;
					if (op === 'DD') this.detectInstream(body.slice(skipSpaces(body, pos)));
				}
			}
			if (NO_OPERANDS.has(this.op)) {
				const start = skipSpaces(body, pos);
				if (start < body.length) push(segments, start, body.length, 'mfc-t-comment');
				this.endStatement(false);
				return;
			}
			pos = skipSpaces(body, pos);
		}

		if (this.op === 'DD' && this.pending) this.detectDlm(body.slice(pos));
		// IF conditions contain spaces: `IF (RC = 0 & STEP1.RC < 4) THEN`.
		const allowSpaces = this.op === 'IF';
		const continues = this.operands(text, pos, segments, allowSpaces);
		this.endStatement(continues);
	}

	/**
	 * Operands from `pos` to column 71. Returns true if the operands continue
	 * on the next line (last operand character is a comma, or a string is open).
	 */
	private operands(text: string, pos: number, segments: AreaRange[], allowSpaces: boolean): boolean {
		const body = text.slice(0, OPERAND_END);
		let lastChar = '';

		if (this.inString) {
			pos = this.string(body, pos, segments, true);
			lastChar = "'";
			if (this.inString) return true;
		}

		while (pos < body.length) {
			const ch = body.charAt(pos);
			if (ch === ' ') {
				if (!allowSpaces) {
					// The operand field ends at the first blank; the rest is a comment.
					const start = skipSpaces(body, pos);
					if (start < body.length) push(segments, start, body.length, 'mfc-t-comment');
					break;
				}
				pos++;
				continue;
			}
			if (ch === "'") {
				pos = this.string(body, pos, segments, false);
				lastChar = "'";
				if (this.inString) return true;
				continue;
			}
			if (ch === '&') {
				const m = /^&&?[A-Z0-9@#$]+\.?/i.exec(body.slice(pos));
				const end = pos + (m ? m[0].length : 1);
				push(segments, pos, end, 'mfc-t-symbol');
				lastChar = body.charAt(end - 1);
				pos = end;
				continue;
			}
			const word = /^[A-Z0-9@#$.\-+]+/i.exec(body.slice(pos));
			if (word) {
				const end = pos + word[0].length;
				const upper = word[0].toUpperCase();
				let cls: string;
				if (body.charAt(end) === '=') {
					push(segments, pos, end + 1, 'mfc-t-param');
					lastChar = '=';
					pos = end + 1;
					continue;
				} else if (/^[+-]?\d+$/.test(word[0])) cls = 'mfc-t-number';
				else if (allowSpaces && upper === 'THEN') cls = 'mfc-t-op';
				else if (VALUES.has(upper)) cls = 'mfc-t-atom';
				else cls = 'mfc-t-plain';
				push(segments, pos, end, cls);
				lastChar = body.charAt(end - 1);
				pos = end;
				continue;
			}
			push(segments, pos, pos + 1, 'mfc-t-punct');
			lastChar = ch;
			pos++;
		}
		return lastChar === ',';
	}

	/** A quoted string starting at `pos` (or continuing from the previous line). Returns the end position. */
	private string(body: string, pos: number, segments: AreaRange[], continued: boolean): number {
		let i = continued ? pos : pos + 1;
		while (i < body.length) {
			if (body.charAt(i) === "'") {
				if (body.charAt(i + 1) === "'") { i += 2; continue; } // '' is an escaped quote
				push(segments, pos, i + 1, 'mfc-t-string');
				this.inString = false;
				return i + 1;
			}
			i++;
		}
		// No closing quote before column 72: the string continues on the next line.
		if (i > pos) push(segments, pos, i, 'mfc-t-string');
		this.inString = true;
		return i;
	}

	private detectInstream(operands: string) {
		const m = /^(\*|DATA)(?=[,\s]|$)/i.exec(operands);
		this.pending = m ? { kind: m[1] === '*' ? 'star' : 'data', dlm: '/*' } : null;
		if (this.pending) this.detectDlm(operands);
	}

	private detectDlm(operands: string) {
		const m = /(?:^|,)DLM=(?:'((?:[^']|'')+)'|([^,\s]+))/i.exec(operands);
		const dlm = m?.[1] ?? m?.[2];
		if (dlm && this.pending) this.pending.dlm = dlm.replace(/''/g, "'");
	}

	private endStatement(continues: boolean) {
		this.continuing = continues || this.inString;
		if (!this.continuing && this.pending) {
			this.data = this.pending;
			this.pending = null;
			this.inData = true;
		}
	}
}

function push(segments: AreaRange[], from: number, to: number, cls: string) {
	if (to > from) segments.push({ from, to, cls });
}

function skipSpaces(text: string, pos: number): number {
	while (pos < text.length && text.charAt(pos) === ' ') pos++;
	return pos;
}

function dataSegments(text: string): AreaRange[] {
	return text.trim() ? [{ from: 0, to: text.length, cls: 'mfc-t-data' }] : [];
}
