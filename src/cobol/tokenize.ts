import { cobol } from '@codemirror/legacy-modes/mode/cobol';

/**
 * COBOL tokenizer for Reading view.
 *
 * Obsidian's editor highlights ```cobol with the classic CodeMirror COBOL
 * mode. Running the same mode here (from @codemirror/legacy-modes, MIT)
 * gives Reading view exactly the same tokens as Live Preview / Source.
 * Its styles: def (cols 1-6), header (cols 73-80), comment, string,
 * number, keyword, builtin, atom, link (the period).
 */

export interface Token {
	from: number;
	to: number;
	/** CodeMirror style name, or null for plain text and spaces. */
	style: string | null;
}

/** Minimal stand-in for CodeMirror's StringStream: only what the COBOL mode uses. */
class LineStream {
	pos = 0;
	start = 0;

	/**
	 * @param fixedColumn Free format: report this column for every token, so
	 *   the mode's column rules (sequence, indicator, ID area) never apply.
	 */
	constructor(
		readonly string: string,
		private readonly fixedColumn: number | null = null,
	) {}

	sol() { return this.pos === 0; }
	eol() { return this.pos >= this.string.length; }
	peek() { return this.string.charAt(this.pos) || undefined; }
	next() { return this.pos < this.string.length ? this.string.charAt(this.pos++) : undefined; }
	column() { return this.fixedColumn ?? this.start; }
	indentation() { return /^\s*/.exec(this.string)?.[0].length ?? 0; }
	current() { return this.string.slice(this.start, this.pos); }
	skipToEnd() { this.pos = this.string.length; }

	eat(match: string | RegExp) {
		const ch = this.string.charAt(this.pos);
		const ok = typeof match === 'string' ? ch === match : ch !== '' && match.test(ch);
		if (ok) { this.pos++; return ch; }
		return undefined;
	}

	eatWhile(match: string | RegExp) {
		const start = this.pos;
		while (this.eat(match) !== undefined) { /* keep eating */ }
		return this.pos > start;
	}

	eatSpace() {
		const start = this.pos;
		// \s also covers non-breaking spaces.
		while (/\s/.test(this.string.charAt(this.pos))) this.pos++;
		return this.pos > start;
	}

	match(pattern: string | RegExp, consume = true): boolean | RegExpMatchArray | null {
		if (typeof pattern === 'string') {
			const ok = this.string.startsWith(pattern, this.pos);
			if (ok && consume) this.pos += pattern.length;
			return ok;
		}
		const m = this.string.slice(this.pos).match(pattern);
		if (!m || m.index !== 0) return null;
		if (consume) this.pos += m[0].length;
		return m;
	}
}

type CobolParser = {
	startState: () => unknown;
	token: (stream: LineStream, state: unknown) => string | null;
};

/**
 * Tokenize one COBOL line with a fresh parser state.
 *
 * Every line starts fresh on purpose. The original mode carries an open
 * string into the next line, so a continued literal (one left open before
 * column 72 and resumed on a `-` line) turned the rest of the program into
 * a string. In COBOL an open literal ends at column 72, and the continuation
 * line reopens it with its own quote, which is exactly what a fresh state
 * per line gives.
 *
 * Adjacent tokens with the same style are merged.
 */
export function tokenizeCobolLine(text: string, freeFormat = false): Token[] {
	const parser = cobol as unknown as CobolParser;
	const state = parser.startState();
	const tokens: Token[] = [];
	// Column 8 (index 7) is Area A: no column rules, and words may run to col 71.
	const stream = new LineStream(text, freeFormat ? 7 : null);
	while (!stream.eol()) {
		stream.start = stream.pos;
		const style = parser.token(stream, state) || null;
		// Guard against a parser step that consumes nothing.
		if (stream.pos === stream.start) stream.pos++;
		const prev = tokens[tokens.length - 1];
		if (prev && prev.style === style && prev.to === stream.start && style !== null) prev.to = stream.pos;
		else tokens.push({ from: stream.start, to: stream.pos, style });
	}
	return tokens;
}
