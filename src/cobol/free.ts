import type { AreaRange } from './areas';
import { tokenizeCobolLine } from './tokenize';

/**
 * Free-format COBOL (```cobol-free): COBOL token colours, no columns.
 * Comments start with `*>` anywhere outside a literal.
 */
export function freeCobolSegments(text: string): AreaRange[] {
	const commentAt = inlineCommentStart(text);
	const code = commentAt === -1 ? text : text.slice(0, commentAt);
	const segments: AreaRange[] = [];
	for (const token of tokenizeCobolLine(code, true)) {
		if (token.style) segments.push({ from: token.from, to: token.to, cls: `mfc-t-${token.style}` });
		else if (code.slice(token.from, token.to).trim()) {
			segments.push({ from: token.from, to: token.to, cls: 'mfc-t-plain' });
		}
	}
	if (commentAt !== -1) segments.push({ from: commentAt, to: text.length, cls: 'mfc-t-comment' });
	return segments;
}

/** Index of `*>` outside quotes, or -1. */
function inlineCommentStart(text: string): number {
	let quote: string | null = null;
	for (let i = 0; i < text.length; i++) {
		const ch = text.charAt(i);
		if (quote) {
			if (ch === quote) quote = null;
		} else if (ch === "'" || ch === '"') {
			quote = ch;
		} else if (ch === '*' && text.charAt(i + 1) === '>') {
			return i;
		}
	}
	return -1;
}
