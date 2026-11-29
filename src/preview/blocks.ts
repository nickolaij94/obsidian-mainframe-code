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
}

function scanFences(rawLines: string[]): Fenced[] {
	const lines = rawLines.map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
	const out: Fenced[] = [];
	for (let i = 0; i < lines.length; i++) {
		const info = parseFence(lines[i]!);
		if (!info) continue;
		const ch = info.marker[0]!;
		let close = -1;
		for (let j = i + 1; j < lines.length; j++) {
			// A closing fence may be indented by up to three spaces.
			const t = lines[j]!.trimEnd().replace(/^ {0,3}/, '');
			if (t.length >= info.marker.length && t[0] === ch && !t.split('').some((c) => c !== ch)) {
				close = j;
				break;
			}
		}
		// An unclosed fence swallows the rest of the note.
		if (close < 0) break;
		out.push({ info, fenceLine: i, closeLine: close, text: lines.slice(i + 1, close).join('\n') });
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
