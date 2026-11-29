import type { SourceLine } from './source';

export type TokenKind = 'word' | 'literal' | 'period';

export interface Token {
	kind: TokenKind;
	/** For literals, the unescaped value without the quotes. */
	text: string;
	/** 1-based line within the block. */
	line: number;
	quote?: '"' | "'";
}

const isSpace = (ch: string | undefined) => ch === undefined || ch === ' ' || ch === '\t';

export function tokenize(lines: SourceLine[]): Token[] {
	const tokens: Token[] = [];
	for (const { text, line } of lines) {
		let i = 0;
		while (i < text.length) {
			const ch = text[i];
			if (isSpace(ch)) {
				i++;
			} else if (ch === '"' || ch === "'") {
				let value = '';
				i++;
				while (i < text.length) {
					if (text[i] === ch) {
						if (text[i + 1] === ch) {
							value += ch;
							i += 2;
							continue;
						}
						i++;
						break;
					}
					value += text[i++];
				}
				tokens.push({ kind: 'literal', text: value, line, quote: ch });
			} else {
				const start = i;
				while (i < text.length && !isSpace(text[i]) && text[i] !== '"' && text[i] !== "'") i++;
				let word = text.slice(start, i);
				const atBoundary = isSpace(text[i]);
				let period = false;
				if (atBoundary && word.endsWith('.')) {
					word = word.slice(0, -1);
					period = true;
				} else if (atBoundary && (word.endsWith(',') || word.endsWith(';'))) {
					word = word.slice(0, -1);
				}
				if (word) tokens.push({ kind: 'word', text: word, line });
				if (period) tokens.push({ kind: 'period', text: '.', line });
			}
		}
	}
	return tokens;
}
