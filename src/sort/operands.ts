/**
 * DFSORT operand syntax: `FIELDS=(1,5,CH,A),EQUALS`, `COND=((1,1,CH,EQ,C'A'),OR,…)`,
 * `BUILD=(1:5,10,15:C'X',3X)`. Parsed into a small tree; each statement
 * gives it meaning (control.ts).
 */

export type Node =
	| { t: 'num'; v: number; text: string }
	| { t: 'word'; v: string }
	/** C'..' (fmt C), X'..' (fmt X) or '..' (fmt ''); repeat from a leading count (3C'*'). */
	| { t: 'str'; fmt: 'C' | 'X' | ''; text: string; repeat: number }
	/** Column position `c:` in BUILD and OVERLAY. */
	| { t: 'col'; v: number }
	| { t: 'op'; v: '&' | '|' | '/' }
	| { t: 'list'; items: Node[] }
	| { t: 'kv'; key: string; value: Node };

export class OperandError extends Error {}

type Tok =
	| { k: 'num'; v: number; text: string }
	| { k: 'word'; v: string }
	| { k: 'str'; fmt: 'C' | 'X' | ''; text: string; repeat: number }
	| { k: 'col'; v: number }
	| { k: 'p'; v: string };

/** Largest number accepted anywhere: bigger ones are typing mistakes, not positions. */
const MAX_NUMBER = 1e15;

function readString(s: string, at: number): { text: string; end: number } {
	// `at` is just past the opening quote; '' stands for one quote.
	let text = '';
	let i = at;
	for (;;) {
		if (i >= s.length) throw new OperandError('quote not closed');
		if (s[i] === "'") {
			if (s[i + 1] === "'") {
				text += "'";
				i += 2;
				continue;
			}
			return { text, end: i + 1 };
		}
		text += s[i];
		i++;
	}
}

export function lex(s: string): Tok[] {
	const out: Tok[] = [];
	let i = 0;
	while (i < s.length) {
		const ch = s[i]!;
		if ('(),=&|/'.includes(ch)) {
			out.push({ k: 'p', v: ch });
			i++;
			continue;
		}
		if (ch === "'") {
			const r = readString(s, i + 1);
			out.push({ k: 'str', fmt: '', text: r.text, repeat: 1 });
			i = r.end;
			continue;
		}
		const num = /^[+-]?\d+/.exec(s.slice(i));
		if (num) {
			const after = i + num[0].length;
			const value = Number(num[0]);
			if (!Number.isFinite(value) || Math.abs(value) > MAX_NUMBER) throw new OperandError(`number too large: ${num[0]}`);
			if (s[after] === ':') {
				out.push({ k: 'col', v: value });
				i = after + 1;
				continue;
			}
			// A repeated literal: 3C'*' or 2X'00'.
			if (/^[CX]'/i.test(s.slice(after, after + 2)) && !/[+-]/.test(num[0])) {
				const r = readString(s, after + 2);
				out.push({ k: 'str', fmt: s[after]!.toUpperCase() as 'C' | 'X', text: r.text, repeat: value });
				i = r.end;
				continue;
			}
			// 5X (blanks), 3Z (binary zeros), and the like are words.
			if (/[A-Za-z]/.test(s[after] ?? '') && !/[+-]/.test(num[0])) {
				const w = /^[A-Za-z0-9@#$]+/.exec(s.slice(i))![0];
				out.push({ k: 'word', v: w.toUpperCase() });
				i += w.length;
				continue;
			}
			out.push({ k: 'num', v: value, text: num[0] });
			i = after;
			continue;
		}
		if (/[CX]/i.test(ch) && s[i + 1] === "'") {
			const r = readString(s, i + 2);
			out.push({ k: 'str', fmt: ch.toUpperCase() as 'C' | 'X', text: r.text, repeat: 1 });
			i = r.end;
			continue;
		}
		const word = /^[A-Za-z@#$][A-Za-z0-9@#$]*/.exec(s.slice(i));
		if (word) {
			const w = word[0].toUpperCase();
			out.push({ k: 'word', v: w });
			i += word[0].length;
			// EDIT=(II,IIT.TT) and SIGNS=(,-) hold pattern text, not operands.
			if ((w === 'EDIT' || w === 'SIGNS') && s.slice(i, i + 2) === '=(') {
				const close = s.indexOf(')', i + 2);
				if (close < 0) throw new OperandError(`${w}= pattern not closed`);
				out.push({ k: 'p', v: '=' });
				out.push({ k: 'str', fmt: '', text: s.slice(i + 2, close), repeat: 1 });
				i = close + 1;
			}
			continue;
		}
		throw new OperandError(`unexpected character ${ch}`);
	}
	return out;
}

class Parser {
	private i = 0;
	constructor(private readonly toks: Tok[]) {}

	private peek(): Tok | undefined {
		return this.toks[this.i];
	}

	private isP(v: string): boolean {
		const t = this.peek();
		return t?.k === 'p' && t.v === v;
	}

	/** Elements up to `)` (inside a list) or the end; commas separate them. */
	items(inList: boolean): Node[] {
		const out: Node[] = [];
		let needComma = false;
		for (;;) {
			const t = this.peek();
			if (!t) {
				if (inList) throw new OperandError('missing )');
				return out;
			}
			if (t.k === 'p' && t.v === ')') {
				if (!inList) throw new OperandError('unexpected )');
				this.i++;
				return out;
			}
			if (t.k === 'p' && t.v === ',') {
				if (!needComma) {
					// Empty element (",,"): DFSORT allows it in a few places; skip.
					this.i++;
					continue;
				}
				needComma = false;
				this.i++;
				continue;
			}
			// `/` (new record) may stand without commas around it.
			if (t.k === 'p' && t.v === '/') {
				out.push({ t: 'op', v: '/' });
				this.i++;
				needComma = false;
				continue;
			}
			if (needComma) throw new OperandError('missing comma');
			const node = this.element();
			out.push(node);
			// A column position runs straight into its item: 10:C'X'.
			needComma = node.t !== 'col';
		}
	}

	private element(): Node {
		const t = this.peek();
		if (!t) throw new OperandError('missing operand');
		this.i++;
		switch (t.k) {
			case 'num':
				return { t: 'num', v: t.v, text: t.text };
			case 'str':
				return { t: 'str', fmt: t.fmt, text: t.text, repeat: t.repeat };
			case 'col':
				return { t: 'col', v: t.v };
			case 'word':
				if (this.isP('=')) {
					this.i++;
					return { t: 'kv', key: t.v, value: this.element() };
				}
				return { t: 'word', v: t.v };
			case 'p':
				if (t.v === '(') return { t: 'list', items: this.items(true) };
				if (t.v === '&' || t.v === '|') return { t: 'op', v: t.v };
				throw new OperandError(`unexpected ${t.v}`);
		}
	}
}

/** Operands of one statement as a list of elements. Throws OperandError. */
export function parseOperands(text: string): Node[] {
	return new Parser(lex(text)).items(false);
}

/** Readable form of a node, for messages and field labels. */
export function nodeText(n: Node): string {
	switch (n.t) {
		case 'num':
			return n.text;
		case 'word':
			return n.v;
		case 'str':
			return `${n.repeat > 1 ? n.repeat : ''}${n.fmt}'${n.text.replace(/'/g, "''")}'`;
		case 'col':
			return `${n.v}:`;
		case 'op':
			return n.v;
		case 'list':
			return `(${n.items.map(nodeText).join(',')})`;
		case 'kv':
			return `${n.key}=${nodeText(n.value)}`;
	}
}
