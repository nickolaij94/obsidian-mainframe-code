import type { SortInputBlock } from '../sort/model';

export interface FenceInfo {
	lang: string;
	preview: boolean;
	names?: string[];
	/** All lowercased words after the language. */
	words: string[];
	/** The backtick or tilde run. */
	marker: string;
}

export interface PreviewBlock {
	/** 0-based. */
	fenceLine: number;
	closeLine: number;
	lang: PreviewLang;
	names?: string[];
	code: string;
	sample?: { fenceLine: number; closeLine: number; text: string };
	/** JCL blocks: the `sortin` blocks that can feed the job, nearest first. */
	inputs?: SortInputBlock[];
	extraSample: boolean;
	/** Inside a blockquote or callout (`> ` lines); `code` has the markers stripped. */
	quoted: boolean;
	/** Inside a callout (`> [!type]`), which Live Preview draws as a rendered widget. */
	callout: boolean;
}

/** Languages whose blocks can have a preview panel: COBOL layouts and JCL SORT steps. */
export type PreviewLang = 'cobol' | 'cobol-free' | 'jcl';

const isPreviewLang = (lang: string | null): lang is PreviewLang => lang === 'cobol' || lang === 'cobol-free' || lang === 'jcl';

/** Fence name of a block of SORT input records. */
export const SORT_INPUT_LANG = 'sortin';

export function parseFence(line: string): FenceInfo | null {
	const m = /^(`{3,}|~{3,})\s*(\S*)(.*)$/.exec(line.replace(/\r$/, ''));
	if (!m) return null;
	const marker = m[1]!;
	// A backtick fence's info string may not contain backticks.
	if (marker[0] === '`' && line.slice(marker.length).includes('`')) return null;
	const rest = (m[3] ?? '').trim();
	const words = rest ? rest.split(/\s+/).map((w) => w.toLowerCase()) : [];
	const info: FenceInfo = { lang: m[2]!, preview: false, words, marker };
	for (const raw of rest ? rest.split(/\s+/) : []) {
		if (raw.toLowerCase() === 'preview') info.preview = true;
		else if (/^preview=./i.test(raw)) {
			info.preview = true;
			info.names = raw
				.slice('preview='.length)
				.split(',')
				.filter(Boolean)
				.map((n) => n.toUpperCase());
		}
	}
	return info;
}

interface Fenced {
	info: FenceInfo;
	fenceLine: number;
	closeLine: number;
	text: string;
	depth: number;
	/** First line of the outermost quote holding the fence, or -1 at top level. */
	quoteStart: number;
	/** The outermost quote is a callout (`> [!type]`). */
	callout: boolean;
}

/** A COBOL or JCL code block, with or without `preview`. */
export interface CodeFence {
	fenceLine: number;
	closeLine: number;
	code: string;
	preview: boolean;
	quoted: boolean;
	/**
	 * Set by findQuotedFence when other quotes would show the same panel and
	 * it could not tell which one this is: the panel must not follow either.
	 */
	twins?: boolean;
}

const QUOTE_LEVEL = /^ {0,3}> ?/;

/** How many `>` markers open the line. */
function quoteDepth(line: string): number {
	let depth = 0;
	while (QUOTE_LEVEL.test(line)) {
		line = line.replace(QUOTE_LEVEL, '');
		depth++;
	}
	return depth;
}

/** The line with `depth` quote markers removed, or null if it has fewer. */
function unquote(line: string, depth: number): string | null {
	for (let d = 0; d < depth; d++) {
		if (!QUOTE_LEVEL.test(line)) return null;
		line = line.replace(QUOTE_LEVEL, '');
	}
	return line;
}

function scanFences(rawLines: string[]): Fenced[] {
	const lines = rawLines.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
	const out: Fenced[] = [];
	for (let i = 0; i < lines.length; i++) {
		const depth = quoteDepth(lines[i]!);
		const info = parseFence(unquote(lines[i]!, depth)!);
		if (!info) continue;
		const ch = info.marker[0]!;
		let close = -1;
		let quoteEnd = -1;
		const body: string[] = [];
		for (let j = i + 1; j < lines.length; j++) {
			const inner = unquote(lines[j]!, depth);
			// The quote ended before the fence closed: the block ends with it.
			if (inner === null) {
				quoteEnd = j;
				break;
			}
			// A closing fence may be indented by up to three spaces.
			const t = inner.trimEnd().replace(/^ {0,3}/, '');
			if (t.length >= info.marker.length && t[0] === ch && !t.split('').some((c) => c !== ch)) {
				close = j;
				break;
			}
			body.push(inner);
		}
		// Its body is code, not more fences: resume after the quote.
		if (quoteEnd >= 0) {
			i = quoteEnd - 1;
			continue;
		}
		// An unclosed fence swallows the rest of the note.
		if (close < 0) break;
		const start = depth > 0 ? quoteStart(lines, i) : -1;
		out.push({
			info,
			fenceLine: i,
			closeLine: close,
			text: body.join('\n'),
			depth,
			quoteStart: start,
			callout: start >= 0 && calloutHeader(lines[start]!) !== null,
		});
		i = close;
	}
	return out;
}

const NBSP = String.fromCharCode(0xa0);

/**
 * Pasted text as source code: LF line ends, and plain spaces for
 * non-breaking ones, which source never needs and which break columns.
 */
export function plainSource(text: string): string {
	return text.replace(/\r\n?/g, '\n').split(NBSP).join(' ');
}

/** Whether `line` closes a fence opened with `marker` (up to three spaces of indent). */
export function closesFence(line: string, marker: string): boolean {
	const t = line.trimEnd().replace(/^ {0,3}/, '');
	return t.length >= marker.length && [...t].every((c) => c === marker[0]);
}

/**
 * Language name of the top-level fenced code block whose body holds line
 * `at` (0-based), or null on a fence line, outside a block, or in a quoted
 * block. An unclosed block runs to the end of the note, as in Markdown.
 */
export function fenceLangAt(rawLines: string[], at: number): string | null {
	let open: FenceInfo | null = null;
	for (let i = 0; i <= at && i < rawLines.length; i++) {
		const line = rawLines[i]!.replace(/\r$/, '');
		if (open) {
			if (closesFence(line, open.marker)) {
				if (i === at) return null;
				open = null;
			} else if (i === at) return open.lang;
		} else {
			open = parseFence(line);
			if (open && i === at) return null;
		}
	}
	return null;
}

/** Whether line `at` (0-based) opens a top-level fenced block, not closing one or sitting inside one. */
export function isOpeningFence(rawLines: string[], at: number): boolean {
	let open: FenceInfo | null = null;
	for (let i = 0; i <= at && i < rawLines.length; i++) {
		const line = rawLines[i]!.replace(/\r$/, '');
		if (open) {
			if (closesFence(line, open.marker)) open = null;
		} else {
			open = parseFence(line);
			if (open && i === at) return true;
		}
	}
	return false;
}

/** First line of the quote holding line `i`. */
function quoteStart(lines: string[], i: number): number {
	let start = i;
	while (start > 0 && quoteDepth(lines[start - 1]!) > 0) start--;
	return start;
}

/** Type and title from a callout's first line (`> [!type] Title`), or null. */
function calloutHeader(line: string): { type: string; title: string } | null {
	const m = /^\s*\[!([^\]]+)\][+-]?\s*(.*)$/.exec(unquote(line, 1) ?? '');
	return m ? { type: m[1]!.trim().toLowerCase(), title: m[2]!.trim() } : null;
}

/** Block text as compared between the note and a rendered code block. */
export const normalizeCode = (text: string) =>
	text
		.replace(/\r/g, '')
		.split('\n')
		.map((l) => l.trimEnd())
		.join('\n')
		.replace(/\n+$/, '');

const toCodeFence = (f: Fenced): CodeFence => ({
	fenceLine: f.fenceLine,
	closeLine: f.closeLine,
	code: f.text,
	preview: f.info.preview,
	quoted: f.depth > 0,
});

/** A rendered callout or blockquote, as read from the page. */
export interface RenderedQuote {
	/** The callout's type (`data-callout`), or null for a plain blockquote. */
	calloutType: string | null;
	/** The callout's title as shown, or null. */
	title: string | null;
	/** Normalized text of every code block in the quote, in order. */
	codes: string[];
	/** Which of `codes` is the block being looked up. */
	index: number;
}

/**
 * The note's COBOL or JCL block shown at `rendered.index` of a rendered quote, when
 * Obsidian does not say where the quote is (Live Preview callouts). The
 * quote must hold the same code blocks, in the same order; the callout's
 * type and title break ties. If several quotes still fit, it answers only
 * when they would all show the same panel (or none). Otherwise nothing: no
 * panel beats the wrong panel.
 */
export function findQuotedFence(
	lines: string[],
	langOf: (name: string) => string | null,
	rendered: RenderedQuote,
): CodeFence | undefined {
	const groups = new Map<number, Fenced[]>();
	for (const f of scanFences(lines)) {
		if (f.quoteStart < 0) continue;
		const group = groups.get(f.quoteStart) ?? [];
		group.push(f);
		groups.set(f.quoteStart, group);
	}
	const candidates: { fence: Fenced; start: number }[] = [];
	for (const [start, group] of groups) {
		if (group.length !== rendered.codes.length) continue;
		if (group.some((f, k) => normalizeCode(f.text) !== rendered.codes[k])) continue;
		const fence = group[rendered.index];
		const lang = fence ? langOf(fence.info.lang) : null;
		if (fence && isPreviewLang(lang)) candidates.push({ fence, start });
	}
	if (candidates.length === 0) return undefined;

	const blocks = findPreviewBlocks(lines, langOf);
	const panelOf = (f: Fenced) => {
		const b = f.info.preview ? blocks.find((x) => x.fenceLine === f.fenceLine) : undefined;
		return b ? JSON.stringify([b.lang, b.names, b.code, b.sample?.text, b.extraSample, b.inputs]) : '';
	};
	const pick = (list: typeof candidates): CodeFence | undefined => {
		if (list.length === 0 || list.some((c) => panelOf(c.fence) !== panelOf(list[0]!.fence))) return undefined;
		const fence = toCodeFence(list[0]!.fence);
		if (list.length > 1) fence.twins = true;
		return fence;
	};
	// A title that fits nothing for certain (none shown, none in the source,
	// or markup that renders differently) fits everything; the tie then
	// stays unresolved unless every quote left shows the same panel.
	const headerFits = (start: number) => {
		const header = calloutHeader(lines[start]!);
		if (rendered.calloutType === null) return header === null;
		if (!header || header.type !== rendered.calloutType.toLowerCase()) return false;
		if (!header.title || rendered.title === null || /[^\p{L}\p{N} .,:;'"?()-]/u.test(header.title)) return true;
		return header.title === rendered.title.trim();
	};
	return pick(candidates) ?? pick(candidates.filter((c) => headerFits(c.start)));
}

/** Every COBOL and JCL block in the note, to match rendered blocks against. */
export function findCodeFences(lines: string[], langOf: (name: string) => string | null): CodeFence[] {
	return scanFences(lines)
		.filter((f) => isPreviewLang(langOf(f.info.lang)))
		.map(toCodeFence);
}

/** A `sortin` fence's block, with `dsn=`, `lrecl=` and `recfm=` from its fence. */
function sortInput(f: Fenced): SortInputBlock {
	const input: SortInputBlock = { text: f.text };
	for (const w of f.info.words) {
		const m = /^(dsn|lrecl|recfm)=(.+)$/.exec(w);
		if (!m) continue;
		if (m[1] === 'dsn') input.dsn = m[2]!.toUpperCase();
		else if (m[1] === 'recfm') input.recfm = m[2]!.toUpperCase();
		else if (/^\d{1,5}$/.test(m[2]!) && Number(m[2]) > 0) input.lrecl = Number(m[2]);
	}
	return input;
}

const isSortInput = (f: Fenced | undefined) => f?.info.lang.toLowerCase() === SORT_INPUT_LANG;

export function findPreviewBlocks(lines: string[], langOf: (name: string) => string | null): PreviewBlock[] {
	const fences = scanFences(lines);
	const blocks: PreviewBlock[] = [];
	/** `sortin` blocks seen so far, nearest last. */
	const sortInputs: SortInputBlock[] = [];
	fences.forEach((f, idx) => {
		if (isSortInput(f)) sortInputs.push(sortInput(f));
		if (!f.info.preview) return;
		const lang = langOf(f.info.lang);
		if (!isPreviewLang(lang)) return;
		const block: PreviewBlock = {
			fenceLine: f.fenceLine,
			closeLine: f.closeLine,
			lang,
			code: f.text,
			extraSample: false,
			quoted: f.depth > 0,
			callout: f.callout,
		};
		if (lang === 'jcl') {
			// Every sortin block above, nearest first; then one right after.
			block.inputs = [...sortInputs].reverse();
			const next = fences[idx + 1];
			if (isSortInput(next)) block.inputs.push(sortInput(next!));
			blocks.push(block);
			return;
		}
		if (f.info.names) block.names = f.info.names;
		const next = fences[idx + 1];
		if (next && next.info.lang.toLowerCase() === 'cobol-sample') {
			block.sample = { fenceLine: next.fenceLine, closeLine: next.closeLine, text: next.text };
			const after = fences[idx + 2];
			block.extraSample = !!after && after.info.lang.toLowerCase() === 'cobol-sample';
		}
		blocks.push(block);
	});
	return blocks;
}
