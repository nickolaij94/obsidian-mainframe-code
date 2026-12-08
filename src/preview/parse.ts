import { parsePicture, pictureSize } from './picture';
import type { Token } from './tokenize';
import type { DataItem, Usage, ValueSpec, Warning } from './types';

type Section = DataItem['section'];

const USAGES: Record<string, Usage> = {
	DISPLAY: 'display',
	BINARY: 'comp',
	COMP: 'comp',
	'COMP-4': 'comp',
	COMPUTATIONAL: 'comp',
	'COMPUTATIONAL-4': 'comp',
	'COMP-1': 'comp-1',
	'COMPUTATIONAL-1': 'comp-1',
	'COMP-2': 'comp-2',
	'COMPUTATIONAL-2': 'comp-2',
	'COMP-3': 'comp-3',
	'COMPUTATIONAL-3': 'comp-3',
	'PACKED-DECIMAL': 'comp-3',
	'COMP-5': 'comp-5',
	'COMPUTATIONAL-5': 'comp-5',
	POINTER: 'pointer',
	INDEX: 'index',
};

type Figurative = Extract<ValueSpec, { kind: 'figurative' }>['name'];

const FIGURATIVES: Record<string, Figurative> = {
	SPACE: 'SPACES',
	SPACES: 'SPACES',
	ZERO: 'ZEROS',
	ZEROS: 'ZEROS',
	ZEROES: 'ZEROS',
	'HIGH-VALUE': 'HIGH-VALUES',
	'HIGH-VALUES': 'HIGH-VALUES',
	'LOW-VALUE': 'LOW-VALUES',
	'LOW-VALUES': 'LOW-VALUES',
	QUOTE: 'QUOTES',
	QUOTES: 'QUOTES',
};

/** Words that start a clause, so they cannot be a data name. */
const CLAUSE_WORDS = new Set([
	'PIC',
	'PICTURE',
	'USAGE',
	'VALUE',
	'VALUES',
	'OCCURS',
	'REDEFINES',
	'BLANK',
	'JUST',
	'JUSTIFIED',
	'SIGN',
	'SYNC',
	'SYNCHRONIZED',
	'GLOBAL',
	'EXTERNAL',
	...Object.keys(USAGES),
]);

/** Words skipped wherever they appear inside an entry. */
const IGNORED = new Set([
	'IS',
	'ARE',
	'TIMES',
	'CHARACTER',
	'GLOBAL',
	'EXTERNAL',
	'LEFT',
	'RIGHT',
]);

/** Divisions before the DATA DIVISION, whose entries are never data items. */
const HEADER_DIVISIONS = new Set(['IDENTIFICATION', 'ID', 'ENVIRONMENT']);

/** Listing-control statements: each alone on its line, with or without a period. */
const LISTING_WORDS = new Set(['EJECT', 'SKIP1', 'SKIP2', 'SKIP3', 'TITLE']);

const OCCURS_WORDS = new Set(['ASCENDING', 'DESCENDING', 'INDEXED', 'DEPENDING', ...CLAUSE_WORDS]);

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const STRING_PREFIXES = new Set(['X', 'N', 'NX', 'NC', 'Z', 'B', 'BX', 'G', 'GX']);

const SECTIONS: Record<string, Section> = {
	'WORKING-STORAGE': 'working-storage',
	'LOCAL-STORAGE': 'local-storage',
	LINKAGE: 'linkage',
	FILE: 'file',
};

const upper = (t: Token | undefined) => (t && t.kind === 'word' ? t.text.toUpperCase() : '');

/** Removes EXEC ... END-EXEC spans. */
function stripExec(tokens: Token[], warnings: Warning[]): Token[] {
	const out: Token[] = [];
	let inExec: Token | undefined;
	for (const t of tokens) {
		const u = upper(t);
		if (inExec) {
			if (u === 'END-EXEC') inExec = undefined;
		} else if (u === 'EXEC' || u === 'EXECUTE') {
			inExec = t;
		} else {
			out.push(t);
		}
	}
	if (inExec) {
		warnings.push({ message: 'EXEC without END-EXEC; rest of block skipped', line: inExec.line });
	}
	return out;
}

/**
 * Removes EJECT, SKIP1/2/3 and TITLE 'literal', each with its own optional
 * period. Left in, one without a period would merge into the next entry.
 * Each must be the only statement on its line, so a word anywhere else
 * (`05 SKIP1 PIC X.`) stays as it is.
 */
function stripListingControl(tokens: Token[]): Token[] {
	const out: Token[] = [];
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i]!;
		const u = upper(t);
		let end = i;
		if (LISTING_WORDS.has(u) && (i === 0 || tokens[i - 1]!.line < t.line)) {
			const sameLine = (k: number) => tokens[k]?.line === t.line;
			if (u === 'TITLE' && sameLine(end + 1) && tokens[end + 1]!.kind === 'literal') end++;
			if (sameLine(end + 1) && tokens[end + 1]!.kind === 'period') end++;
			// Alone on its line (TITLE needs its literal): a listing statement.
			if (!sameLine(end + 1) && (u !== 'TITLE' || end > i)) {
				i = end;
				continue;
			}
		}
		out.push(t);
	}
	return out;
}

/** Splits into period-terminated entries (period tokens dropped). */
function splitEntries(tokens: Token[]): Token[][] {
	const entries: Token[][] = [];
	let cur: Token[] = [];
	for (const t of tokens) {
		if (t.kind === 'period') {
			if (cur.length) entries.push(cur);
			cur = [];
		} else {
			cur.push(t);
		}
	}
	if (cur.length) entries.push(cur);
	return entries;
}

function isDivision(entry: Token[], name: string): boolean {
	return upper(entry[0]) === name && upper(entry[1]) === 'DIVISION';
}

/** PICTURE positions a block may expand in all: about fifteen of the largest records. */
const PICTURE_BUDGET = 500_000;

type PictureResult = ReturnType<typeof parsePicture>;

interface PictureReader {
	/** The parsed PICTURE, or undefined once the block's budget is spent. */
	get(text: string, line: number): PictureResult | undefined;
}

/**
 * Parses each distinct PICTURE once and caps the positions a block expands,
 * so a block of many huge pictures cannot make the preview slow.
 */
function pictureReader(warnings: Warning[]): PictureReader {
	const cache = new Map<string, PictureResult>();
	let left = PICTURE_BUDGET;
	let warned = false;
	return {
		get(text, line) {
			const known = cache.get(text);
			if (known) return known;
			const size = pictureSize(text);
			if (size > left) {
				if (!warned) {
					warned = true;
					warnings.push({ message: 'PICTUREs in this block are too large in all; later ones not read', line });
				}
				return undefined;
			}
			left -= size;
			const res = parsePicture(text);
			cache.set(text, res);
			return res;
		},
	};
}

export function parseDataItems(tokens: Token[]): { records: DataItem[]; warnings: Warning[] } {
	const records: DataItem[] = [];
	const warnings: Warning[] = [];
	const pictures = pictureReader(warnings);
	const entries = splitEntries(stripListingControl(stripExec(tokens, warnings)));

	const dataAt = entries.findIndex((e) => isDivision(e, 'DATA'));
	const start = dataAt < 0 ? 0 : dataAt + 1;
	// null means a section whose entries are not data items (REPORT, SCREEN, ...).
	let section: Section | null = 'none';
	let stack: DataItem[] = [];
	// Inside IDENTIFICATION or ENVIRONMENT DIVISION (a snippet with no DATA
	// DIVISION header): paragraphs and free-form comment entries, not data.
	let header = false;
	let warnedHeader = false;

	for (const entry of entries.slice(start)) {
		const head = entry[0];
		if (!head) continue;
		if (isDivision(entry, 'PROCEDURE')) break;
		const first = upper(entry[0]);

		if (upper(entry[1]) === 'DIVISION' && HEADER_DIVISIONS.has(first)) {
			header = true;
			continue;
		}
		if (header) {
			// DATA DIVISION or one of its section headers ends it. A comment
			// entry can swallow the period before it (AUTHOR. JOE'S CODE.), so
			// look anywhere in the entry. One that reads like a header ends it too.
			const at = entry.findIndex(
				(t, k) =>
					(SECTIONS[upper(t)] !== undefined && upper(entry[k + 1]) === 'SECTION') ||
					(upper(t) === 'DATA' && upper(entry[k + 1]) === 'DIVISION'),
			);
			if (at >= 0) {
				header = false;
				if (upper(entry[at]) !== 'DATA') {
					section = SECTIONS[upper(entry[at])]!;
					stack = [];
				}
				continue;
			} else {
				// Possibly comment text (DATE-WRITTEN. 01 JAN 2020.), so warn once and say why.
				if (!warnedHeader && head.kind === 'word' && /^\d{1,2}$/.test(head.text) && !/^(66|88)$/.test(head.text)) {
					warnedHeader = true;
					warnings.push({
						message: `Line ${head.line}: level ${head.text} is before DATA DIVISION or a SECTION header; entries there are not shown`,
						line: head.line,
					});
				}
				continue;
			}
		}

		if (entry.length >= 2 && upper(entry[1]) === 'SECTION') {
			section = SECTIONS[first] ?? null;
			stack = [];
			continue;
		}
		if (first === 'FD' || first === 'SD') {
			stack = [];
			continue;
		}
		if (first === 'COPY') {
			warnings.push({ message: `COPY ${entry[1]?.text.toUpperCase() ?? ''} not expanded`, line: head.line });
			continue;
		}
		if (head.kind !== 'word' || !/^\d{1,2}$/.test(head.text)) {
			if (section !== null && upper(entry[1]) !== 'DIVISION') {
				warnings.push({
					message: `Line ${head.line}: expected a level number, found ${head.text}; entry skipped`,
					line: head.line,
				});
			}
			continue;
		}
		const level = Number(head.text);
		if (level === 66 || level === 88 || section === null) continue;
		// Only 01-49 and 77 describe storage. Level 0 shows up while 01 is
		// being typed, and must not reach the stack walk below.
		if (!(level >= 1 && level <= 49) && level !== 77) {
			warnings.push({
				message: `Line ${head.line}: invalid level number ${head.text}; entry skipped`,
				line: head.line,
			});
			continue;
		}

		if (level === 1 || level === 77) stack = [];
		else while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop();
		let parent = stack[stack.length - 1];
		// An elementary item (with a PICTURE) cannot have subordinates.
		if (parent?.picture) {
			parent = undefined;
			stack = [];
		}

		const item = parseEntry(
			entry,
			head.line,
			level,
			section,
			parent?.usage ?? 'display',
			parent?.signSeparate,
			warnings,
			pictures,
		);
		if (parent) parent.children.push(item);
		else {
			records.push(item);
			if (level !== 1 && level !== 77) {
				warnings.push({
					message: `${item.name}: no enclosing 01 level; shown as its own record`,
					line: head.line,
				});
			}
		}
		stack.push(item);
	}

	return { records, warnings };
}

function parseEntry(
	entry: Token[],
	line: number,
	level: number,
	section: Section,
	inheritedUsage: Usage,
	inheritedSign: DataItem['signSeparate'],
	warnings: Warning[],
	pictures: PictureReader,
): DataItem {
	let i = 1;
	let name = 'FILLER';
	const nameTok = entry[i];
	if (nameTok && nameTok.kind === 'word' && !CLAUSE_WORDS.has(upper(nameTok))) {
		name = nameTok.text.toUpperCase();
		i++;
	}

	const item: DataItem = {
		level,
		name,
		usage: inheritedUsage,
		blankWhenZero: false,
		justified: false,
		children: [],
		line,
		section,
	};

	const warn = (message: string, line: number) =>
		warnings.push({ message: `${name}: ${message}`, line });
	const skipWord = (w: string) => {
		if (upper(entry[i]) === w) i++;
	};

	let sync = false;
	let ownSign = false;
	while (i < entry.length) {
		const tok = entry[i];
		i++;
		if (!tok) break;
		const u = upper(tok);
		if (tok.kind !== 'word') {
			warn(`unsupported clause ${tok.text}`, tok.line);
			break;
		}
		if (u === 'SYNC' || u === 'SYNCHRONIZED') {
			sync = true;
			continue;
		}
		if (IGNORED.has(u)) continue;

		if (u === 'PIC' || u === 'PICTURE') {
			skipWord('IS');
			const p = entry[i];
			if (!p || p.kind !== 'word') {
				warn(`unsupported clause ${tok.text}`, tok.line);
				break;
			}
			i++;
			const res = pictures.get(p.text, p.line);
			if (!res) continue;
			if ('error' in res) warn(`invalid PICTURE ${p.text} (${res.error})`, p.line);
			else item.picture = res;
		} else if (u === 'USAGE' || u in USAGES) {
			let w = u;
			if (u === 'USAGE') {
				skipWord('IS');
				w = upper(entry[i]);
				i++;
			}
			const usage = USAGES[w];
			if (!usage) {
				warn(`unsupported clause ${entry[i - 1]?.text ?? u}`, tok.line);
				break;
			}
			item.usage = usage;
		} else if (u === 'VALUE' || u === 'VALUES') {
			skipWord('IS');
			skipWord('ARE');
			const value = parseValue(entry, i);
			if (!value) {
				warn('unsupported VALUE', tok.line);
				break;
			}
			item.value = value.spec;
			i = value.next;
		} else if (u === 'OCCURS') {
			const a = entry[i];
			if (!a || a.kind !== 'word' || !/^\d+$/.test(a.text)) {
				warn('unsupported clause OCCURS', tok.line);
				break;
			}
			i++;
			let max = Number(a.text);
			if (upper(entry[i]) === 'TO') {
				const b = entry[i + 1];
				if (!b || b.kind !== 'word' || !/^\d+$/.test(b.text)) {
					warn('unsupported clause OCCURS', tok.line);
					break;
				}
				max = Number(b.text);
				i += 2;
			}
			item.occurs = max;
			skipWord('TIMES');
			for (;;) {
				const w = upper(entry[i]);
				if (w === 'DEPENDING') {
					i++;
					skipWord('ON');
					i++; // the controlling data name
					warn(`OCCURS DEPENDING ON uses the maximum (${max})`, tok.line);
				} else if (w === 'ASCENDING' || w === 'DESCENDING' || w === 'INDEXED') {
					i++;
					skipWord('KEY');
					skipWord('BY');
					skipWord('IS');
					while (entry[i]?.kind === 'word' && !OCCURS_WORDS.has(upper(entry[i]))) i++;
				} else break;
			}
		} else if (u === 'REDEFINES') {
			const r = entry[i];
			if (!r || r.kind !== 'word') {
				warn('unsupported clause REDEFINES', tok.line);
				break;
			}
			item.redefines = r.text.toUpperCase();
			i++;
		} else if (u === 'BLANK') {
			skipWord('WHEN');
			if (FIGURATIVES[upper(entry[i])] !== 'ZEROS') {
				warn('unsupported clause BLANK', tok.line);
				break;
			}
			i++;
			item.blankWhenZero = true;
		} else if (u === 'JUST' || u === 'JUSTIFIED') {
			item.justified = true;
		} else if (u === 'SIGN') {
			skipWord('IS');
			const side = upper(entry[i]);
			if (side !== 'LEADING' && side !== 'TRAILING') {
				warn('unsupported clause SIGN', tok.line);
				break;
			}
			i++;
			ownSign = true;
			if (upper(entry[i]) === 'SEPARATE') {
				i++;
				item.signSeparate = side === 'LEADING' ? 'leading' : 'trailing';
			} else if (side === 'LEADING') {
				// IBM overpunches the first digit; the preview only overpunches the last.
				warn('SIGN LEADING without SEPARATE not supported; sign shown on the last digit', tok.line);
			}
		} else {
			warn(`unsupported clause ${tok.text}`, tok.line);
			break;
		}
	}
	// SIGN SEPARATE on a group applies to the signed numeric items under it.
	if (!ownSign && inheritedSign) {
		const pic = item.picture;
		if (!pic || (pic.category === 'numeric' && pic.signed)) item.signSeparate = inheritedSign;
	}
	if (sync && item.usage !== 'display') warn('SYNC ignored (no slack bytes added)', line);
	return item;
}

function parseValue(entry: Token[], i: number): { spec: ValueSpec; next: number } | null {
	const t = entry[i];
	if (!t) return null;
	if (t.kind === 'literal') return { spec: { kind: 'literal', text: t.text }, next: i + 1 };
	if (t.kind !== 'word') return null;
	const u = t.text.toUpperCase();
	if (u === 'ALL') {
		const a = entry[i + 1];
		if (!a) return null;
		if (a.kind === 'literal') return { spec: { kind: 'all', text: a.text }, next: i + 2 };
		const fig = FIGURATIVES[upper(a)];
		return fig ? { spec: { kind: 'figurative', name: fig }, next: i + 2 } : null;
	}
	const fig = FIGURATIVES[u];
	if (fig) return { spec: { kind: 'figurative', name: fig }, next: i + 1 };
	if (STRING_PREFIXES.has(u) && entry[i + 1]?.kind === 'literal') return null;
	if (NUMBER.test(t.text)) return { spec: { kind: 'number', text: t.text }, next: i + 1 };
	return null;
}
