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
	lang: 'cobol' | 'cobol-free';
	names?: string[];
	code: string;
	sample?: { fenceLine: number; closeLine: number; text: string };
	extraSample: boolean;
	/** Inside a blockquote or callout (`> ` lines); `code` has the markers stripped. */
	quoted: boolean;
}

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
		let quoteEnded = false;
		const body: string[] = [];
		for (let j = i + 1; j < lines.length; j++) {
			const inner = unquote(lines[j]!, depth);
			// The quote ended before the fence closed: the block ends with it.
			if (inner === null) {
				quoteEnded = true;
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
		if (quoteEnded) continue;
		// An unclosed fence swallows the rest of the note.
		if (close < 0) break;
		out.push({ info, fenceLine: i, closeLine: close, text: body.join('\n'), depth });
		i = close;
	}
	return out;
}

export function findPreviewBlocks(lines: string[], langOf: (name: string) => string | null): PreviewBlock[] {
	const fences = scanFences(lines);
	const blocks: PreviewBlock[] = [];
	fences.forEach((f, idx) => {
		if (!f.info.preview) return;
		const lang = langOf(f.info.lang);
		if (lang !== 'cobol' && lang !== 'cobol-free') return;
		const block: PreviewBlock = {
			fenceLine: f.fenceLine,
			closeLine: f.closeLine,
			lang,
			code: f.text,
			extraSample: false,
			quoted: f.depth > 0,
		};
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
