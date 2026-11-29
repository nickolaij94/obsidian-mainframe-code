import { formatAlnum, formatNumber, parseDecimal } from './picture';
import type { DataItem, Decimal, Field, Picture, RecordLayout, ValueSpec, Warning } from './types';

const PLACEHOLDER = '·';
const ZERO: Decimal = { negative: false, int: '0', frac: '' };

const isNumeric = (pic: Picture): boolean => pic.category === 'numeric' || pic.category === 'numeric-edited';

const fit = (text: string, length: number): string =>
	text.length >= length ? text.slice(0, length) : text.padEnd(length);

const repeatTo = (text: string, length: number): string => {
	if (!text) return ' '.repeat(length);
	return text.repeat(Math.ceil(length / text.length)).slice(0, length);
};

/**
 * The field's initial content from its VALUE clause. Enterprise COBOL initialises
 * independently of JUSTIFIED and BLANK WHEN ZERO, so neither applies here.
 */
function valueText(field: Field, spec: ValueSpec): string {
	const { item, length } = field;
	const pic = item.picture;
	const opts = { signSeparate: item.signSeparate };
	switch (spec.kind) {
		case 'figurative':
			switch (spec.name) {
				case 'SPACES':
					return ' '.repeat(length);
				case 'ZEROS':
					return pic && isNumeric(pic) ? formatNumber(pic, ZERO, opts).text : '0'.repeat(length);
				case 'QUOTES':
					return '"'.repeat(length);
				default:
					return PLACEHOLDER.repeat(length);
			}
		case 'all':
			return repeatTo(spec.text, length);
		case 'number': {
			const dec = parseDecimal(spec.text);
			if (pic && isNumeric(pic) && dec) return formatNumber(pic, dec, opts).text;
			return pic ? formatAlnum(pic, spec.text).text : fit(spec.text, length);
		}
		case 'literal':
			return pic ? formatAlnum(pic, spec.text).text : fit(spec.text, length);
	}
}

const maxDecimal = (pic: Picture): Decimal => ({
	negative: false,
	int: '9'.repeat(pic.intDigits) + '0'.repeat(pic.scale),
	frac: '9'.repeat(pic.fracDigits),
});

/** 1 in the units position, or the smallest representable value when there are only fraction digits. */
const smallDecimal = (pic: Picture): Decimal =>
	pic.intDigits > 0
		? { negative: false, int: '0'.repeat(pic.intDigits - 1) + '1' + '0'.repeat(pic.scale), frac: '' }
		: { negative: false, int: '', frac: '0'.repeat(pic.fracDigits - 1) + '1' };

/** Rendered texts of the generated variants of a field. */
export function fieldVariants(field: Field): string[] {
	const { item, length } = field;
	if (length === 0) return [''];
	if (item.usage !== 'display') return ['#'.repeat(length)];
	if (item.value) return [valueText(field, item.value)];
	const pic = item.picture;
	if (!pic) return [' '.repeat(length)];
	const opts = { blankWhenZero: item.blankWhenZero, signSeparate: item.signSeparate };
	switch (pic.category) {
		case 'alphanumeric':
		case 'alphanumeric-edited':
			return [formatAlnum(pic, 'X'.repeat(pic.length), { justified: item.justified }).text];
		case 'alphabetic':
			return ['A'.repeat(length)];
		case 'numeric':
			return [formatNumber(pic, maxDecimal(pic), opts).text];
		case 'numeric-edited': {
			const largest = maxDecimal(pic);
			const out = [formatNumber(pic, largest, opts).text, formatNumber(pic, smallDecimal(pic), opts).text];
			if (pic.signed) out.push(formatNumber(pic, { ...largest, negative: true }, opts).text);
			return out;
		}
	}
}

/** Number of generated rows needed to show every field's variants. */
export function generatedRowCount(layout: RecordLayout): number {
	return Math.max(1, ...layout.fields.map((f) => fieldVariants(f).length));
}

/** Per layout: item name -> name of the first group VALUE item that contains it. Built once. */
const heldBy = new WeakMap<RecordLayout, Map<string, string>>();

/** Name of the group VALUE item that contains an item with this (subscript-free) name, if any. */
function groupHolding(layout: RecordLayout, name: string): string | undefined {
	let map = heldBy.get(layout);
	if (!map) {
		map = new Map();
		// Each item once, however many occurrences of it the layout has.
		const seen = new Set<DataItem>();
		const walk = (item: DataItem, group: string) => {
			for (const c of item.children) {
				if (!map!.has(c.name)) map!.set(c.name, group);
				walk(c, group);
			}
		};
		for (const f of layout.fields) {
			if (!f.groupValue || seen.has(f.item)) continue;
			seen.add(f.item);
			walk(f.item, f.name);
		}
		heldBy.set(layout, map);
	}
	return map.get(name);
}

export function renderLine(
	layout: RecordLayout,
	variant: number,
	values?: ReadonlyMap<string, string>,
): { text: string; warnings: Warning[] } {
	const warnings: Warning[] = [];
	const warn = (message: string, line?: number) => warnings.push(line === undefined ? { message } : { message, line });
	const rec = layout.name;
	const chars: string[] = Array.from({ length: layout.length }, () => ' ');

	const byPath = new Map<string, Field>();
	for (const f of layout.fields) if (!byPath.has(f.path)) byPath.set(f.path, f);

	const given = new Map<Field, string>();
	for (const [key, value] of values ?? []) {
		const field = byPath.get(key);
		if (field) {
			given.set(field, value);
			continue;
		}
		const group = groupHolding(layout, key.replace(/\(.*$/, ''));
		warn(group ? `${rec}: ${key} is inside group VALUE ${group}, value ignored` : `${rec}: no field ${key}`);
	}

	const generated = (f: Field): string => {
		const { item } = f;
		if (f.length === 0) {
			warn(`${rec}: ${f.path} has no usable PICTURE`, item.line);
			return '';
		}
		if (item.usage !== 'display') {
			warn(`${rec}: ${f.path} is USAGE ${item.usage.toUpperCase()}, shown as #`, item.line);
		} else if (item.value?.kind === 'figurative' && (item.value.name === 'HIGH-VALUES' || item.value.name === 'LOW-VALUES')) {
			warn(`${rec}: ${f.path} VALUE ${item.value.name} shown as ${PLACEHOLDER}`, item.line);
		}
		const all = fieldVariants(f);
		return all[Math.min(variant, all.length - 1)]!;
	};

	/** Moves a user value into the field; undefined when the field cannot take it. */
	const moved = (f: Field, value: string): string | undefined => {
		const { item } = f;
		const pic = item.picture;
		const label = `${rec}: ${f.path} value ${value}`;
		if (f.length === 0 || item.usage !== 'display') return undefined;
		if (!pic) {
			if (value.length > f.length) warn(`${label} is too long for group ${f.name} (${f.length} bytes)`, item.line);
			return fit(value, f.length);
		}
		if (isNumeric(pic)) {
			const dec = parseDecimal(value);
			if (!dec) {
				warn(`${label} is not a number`, item.line);
				return undefined;
			}
			if (dec.negative && !pic.signed && /[1-9]/.test(dec.int + dec.frac)) {
				warn(`${label} is negative, sign dropped (PIC ${pic.source})`, item.line);
			}
			const r = formatNumber(pic, dec, { blankWhenZero: item.blankWhenZero, signSeparate: item.signSeparate });
			if (r.truncated) warn(`${label} loses digits (PIC ${pic.source})`, item.line);
			return r.text;
		}
		const r = formatAlnum(pic, value, { justified: item.justified });
		if (r.truncated) warn(`${label} is too long for PIC ${pic.source}`, item.line);
		return r.text;
	};

	for (const f of layout.fields) {
		const value = given.get(f);
		const text = (value !== undefined ? moved(f, value) : undefined) ?? generated(f);
		const piece = fit(text, f.length);
		if (f.offset + f.length > layout.length) {
			warn(`${rec}: ${f.path} extends past the end of the record, cut`, f.item.line);
		}
		for (let i = 0; i < piece.length && f.offset + i < layout.length; i++) chars[f.offset + i] = piece[i]!;
	}
	return { text: chars.join(''), warnings };
}

export interface SampleRow {
	record: string;
	values: Map<string, string>;
	line: number;
}

/** Parses `FIELD = value, ...` pairs; returns null on a syntax error. */
function parsePairs(text: string): Map<string, string> | null {
	const values = new Map<string, string>();
	let i = 0;
	const skipSpace = () => {
		while (i < text.length && /\s/.test(text[i]!)) i++;
	};
	for (;;) {
		skipSpace();
		if (i >= text.length) return values;
		// Commas inside (...) belong to a subscript, not to the pair list.
		let eq = -1;
		let depth = 0;
		for (let j = i; j < text.length; j++) {
			const c = text[j]!;
			if (c === '(') depth++;
			else if (c === ')') depth = Math.max(0, depth - 1);
			else if (depth === 0 && c === ',') break;
			else if (depth === 0 && c === '=') {
				eq = j;
				break;
			}
		}
		if (eq < 0) return null;
		const key = text
			.slice(i, eq)
			.trim()
			.toUpperCase()
			.replace(/\s*\(\s*/g, '(')
			.replace(/\s*\)/g, ')')
			.replace(/\s*,\s*/g, ',');
		if (!key || /\s/.test(key)) return null;
		i = eq + 1;
		skipSpace();
		let value: string;
		if (text[i] === '"') {
			const close = text.indexOf('"', i + 1);
			if (close < 0) return null;
			value = text.slice(i + 1, close);
			i = close + 1;
			skipSpace();
			if (i < text.length && text[i] !== ',') return null;
		} else {
			const end = text.indexOf(',', i);
			value = text.slice(i, end < 0 ? text.length : end).trim();
			i = end < 0 ? text.length : end;
		}
		values.set(key, value);
		if (text[i] === ',') i++;
	}
}

export function parseSampleBlock(text: string): { rows: SampleRow[]; warnings: Warning[] } {
	const rows: SampleRow[] = [];
	const warnings: Warning[] = [];
	text.split(/\r?\n/).forEach((raw, index) => {
		const line = index + 1;
		if (!raw.trim()) return;
		const colon = raw.indexOf(':');
		const name = (colon < 0 ? raw : raw.slice(0, colon)).trim().toUpperCase();
		const values = name && !/\s/.test(name) ? parsePairs(colon < 0 ? '' : raw.slice(colon + 1)) : null;
		if (!values) {
			warnings.push({ message: `Line ${line}: expected RECORD or RECORD: FIELD = value`, line });
			return;
		}
		rows.push({ record: name, values, line });
	});
	return { rows, warnings };
}
