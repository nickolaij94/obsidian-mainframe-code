import type { Warning } from './types';

/** One logical source line. `line` is 1-based within the block. */
export interface SourceLine {
	text: string;
	line: number;
}

const TEXT_START = 7; // 0-based index of column 8
const TEXT_END = 72; // exclusive 0-based index (column 72 inclusive)

function expandTabs(line: string): string {
	if (!line.includes('\t')) return line;
	let out = '';
	for (const ch of line) {
		if (ch === '\t') out += ' '.repeat(8 - (out.length % 8));
		else out += ch;
	}
	return out;
}

/** Returns the quote character of the literal still open at the end of `text`, if any. */
function openQuote(text: string): string | undefined {
	let q: string | undefined;
	for (const ch of text) {
		if (q) {
			if (ch === q) q = undefined; // a doubled quote toggles twice
		} else if (ch === '"' || ch === "'") {
			q = ch;
		}
	}
	return q;
}

/** Removes a `*>` comment outside literals; `q` is the quote of a literal already open at the start. */
function stripComment(line: string, q?: string): string {
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (q) {
			if (ch === q) q = undefined;
		} else if (ch === '"' || ch === "'") {
			q = ch;
		} else if (ch === '*' && line[i + 1] === '>') {
			return line.slice(0, i);
		}
	}
	return line;
}

export function extractSource(blockText: string, format: 'fixed' | 'free'): { lines: SourceLine[]; warnings: Warning[] } {
	const warnings: Warning[] = [];
	const raw = blockText.split(/\r?\n/);

	if (format === 'free') {
		return { lines: raw.map((text, i) => ({ text: stripComment(text), line: i + 1 })), warnings };
	}

	const lines: SourceLine[] = [];
	/** Length of the most recent physical segment of each kept line, for continuation padding. */
	const segLen: number[] = [];
	let tabWarned = false;
	/** Physical line of the last kept line when it ends inside an open literal. */
	let openAt: number | undefined;
	const unclosed = (at: number) =>
		warnings.push({ message: `Line ${at}: literal not closed before column 72`, line: at });

	raw.forEach((original, i) => {
		const line = i + 1;
		if (original.includes('\t') && !tabWarned) {
			tabWarned = true;
			warnings.push({ message: 'Tab characters expanded to 8 columns', line });
		}
		const src = expandTabs(original);
		const indicator = src.length > 6 ? src[6] : ' ';
		if (indicator === '*' || indicator === '/' || indicator === 'D' || indicator === 'd') return;

		const text = src.slice(TEXT_START, TEXT_END);
		if (openAt !== undefined && indicator !== '-') unclosed(openAt);
		openAt = undefined;

		if (indicator === '-') {
			const prev = lines[lines.length - 1];
			const q = prev ? openQuote(prev.text) : undefined;
			const at = q ? text.indexOf(q) : -1;
			if (prev && q && at >= 0) {
				const width = TEXT_END - TEXT_START;
				const last = segLen.length - 1;
				const used = segLen[last] ?? width;
				if (used < width) prev.text += ' '.repeat(width - used);
				prev.text += stripComment(text.slice(at + 1), q);
				segLen[last] = text.length;
				if (openQuote(prev.text)) openAt = line;
				return;
			}
			warnings.push({ message: 'Continuation line has no open literal to continue', line });
		}

		const kept = stripComment(text);
		lines.push({ text: kept, line });
		segLen.push(text.length);
		if (openQuote(kept)) openAt = line;
	});
	if (openAt !== undefined) unclosed(openAt);

	return { lines, warnings };
}
