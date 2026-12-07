import { bytesOf, textOf } from './ebcdic';

/**
 * Field formats the preview evaluates. Records are text, so the binary
 * formats (PD, BI, FI) are read from the EBCDIC bytes of that text, exactly
 * as z/OS would read the same bytes.
 */
export type Format = 'CH' | 'AC' | 'ZD' | 'PD' | 'BI' | 'FI' | 'FS' | 'CSF' | 'UFF' | 'SFF';

export const FORMATS = new Set<string>(['CH', 'AC', 'ZD', 'PD', 'BI', 'FI', 'FS', 'CSF', 'UFF', 'SFF']);

/** Real DFSORT formats the preview does not evaluate. */
export const OTHER_FORMATS =
	/^(AQ|ASL|AST|CLO|CSL|CST|CTO|FL|OL|OT|TL|TT|PD0|ZDF|ZDC|DT\d|DC\d|DE\d|TM\d|TC\d|TE\d|Y2[A-Z]|Y2|D1|D2)$/;

export const NUMERIC = new Set<Format>(['ZD', 'PD', 'BI', 'FI', 'FS', 'CSF', 'UFF', 'SFF']);

export const isNumeric = (f: Format) => NUMERIC.has(f);

const NAMES: Record<Format, string> = {
	CH: 'character',
	AC: 'ASCII character',
	ZD: 'zoned decimal',
	PD: 'packed decimal',
	BI: 'unsigned binary',
	FI: 'signed binary',
	FS: 'signed numeric',
	CSF: 'signed numeric',
	UFF: 'unsigned free form',
	SFF: 'signed free form',
};

export const formatName = (f: Format) => NAMES[f];

/** Largest length per format (bytes). */
export const MAX_LENGTH: Record<Format, number> = {
	CH: 4092,
	AC: 4092,
	ZD: 31,
	PD: 16,
	BI: 4092,
	FI: 256,
	FS: 32,
	CSF: 32,
	UFF: 44,
	SFF: 44,
};

export interface NumberValue {
	value: bigint;
	/** Why the field is not valid data in its format, if it is not. */
	invalid?: string;
}

function binary(bytes: number[], signed: boolean): bigint {
	let v = 0n;
	for (const b of bytes) v = (v << 8n) | BigInt(b);
	if (signed && bytes.length > 0 && (bytes[0]! & 0x80) !== 0) v -= 1n << BigInt(bytes.length * 8);
	return v;
}

function zoned(bytes: number[]): NumberValue {
	let v = 0n;
	let invalid: string | undefined;
	for (const b of bytes) {
		const d = b & 0x0f;
		if (d > 9) invalid = 'not zoned decimal';
		v = v * 10n + BigInt(d > 9 ? 0 : d);
	}
	const zone = (bytes[bytes.length - 1] ?? 0) >> 4;
	return { value: zone === 0xd || zone === 0xb ? -v : v, invalid };
}

function packed(bytes: number[]): NumberValue {
	let v = 0n;
	let invalid: string | undefined;
	for (let i = 0; i < bytes.length; i++) {
		const b = bytes[i]!;
		const digits = i === bytes.length - 1 ? [b >> 4] : [b >> 4, b & 0x0f];
		for (const d of digits) {
			if (d > 9) invalid = 'not packed decimal';
			v = v * 10n + BigInt(d > 9 ? 0 : d);
		}
	}
	const sign = (bytes[bytes.length - 1] ?? 0) & 0x0f;
	if (sign < 0xa) invalid = 'not packed decimal';
	return { value: sign === 0xd || sign === 0xb ? -v : v, invalid };
}

/** CSF/FS: leading blanks, an optional sign, then digits. */
function signedText(text: string): NumberValue {
	const m = /^ *([+-]?)(\d*) *$/.exec(text);
	if (m) {
		const v = m[2] ? BigInt(m[2]) : 0n;
		return { value: m[1] === '-' ? -v : v };
	}
	const digits = text.replace(/\D/g, '');
	const v = digits ? BigInt(digits) : 0n;
	return { value: text.includes('-') ? -v : v, invalid: 'not a signed number' };
}

function freeForm(text: string, signed: boolean): NumberValue {
	const digits = text.replace(/\D/g, '');
	const v = digits ? BigInt(digits) : 0n;
	return { value: signed && /[-)]/.test(text) ? -v : v };
}

/** The numeric value of a field's text in a numeric format. */
export function numberOf(text: string, fmt: Format): NumberValue {
	switch (fmt) {
		case 'ZD':
			return zoned(bytesOf(text));
		case 'PD':
			return packed(bytesOf(text));
		case 'BI':
			return { value: binary(bytesOf(text), false) };
		case 'FI':
			return { value: binary(bytesOf(text), true) };
		case 'FS':
		case 'CSF':
			return signedText(text);
		case 'UFF':
			return freeForm(text, false);
		case 'SFF':
			return freeForm(text, true);
		default:
			return { value: 0n, invalid: 'not numeric' };
	}
}

/** Digits a numeric field can hold, as DFSORT counts them for editing. */
export function digitsOf(fmt: Format, len: number): number {
	switch (fmt) {
		case 'PD':
			return len * 2 - 1;
		case 'BI':
		case 'FI':
			return len >= 8 ? 20 : len >= 4 ? 10 : len >= 2 ? 5 : 3;
		case 'FS':
		case 'CSF':
			return Math.max(1, len - 1);
		default:
			return len;
	}
}

const abs = (v: bigint) => (v < 0n ? -v : v);

/**
 * `value` written back in `fmt` over `len` bytes, or null when it does not
 * fit. Positive zoned results get an F zone (DFSORT's ZDPRINT=YES default)
 * unless `zdPrint` is false, then C; negative ones a D zone.
 */
export function encodeNumber(value: bigint, fmt: Format, len: number, zdPrint = true): string | null {
	const digits = abs(value).toString();
	switch (fmt) {
		case 'ZD': {
			if (digits.length > len) return null;
			const padded = digits.padStart(len, '0');
			const bytes = bytesOf(padded);
			const zone = value < 0n ? 0xd0 : zdPrint ? 0xf0 : 0xc0;
			bytes[len - 1] = zone | (bytes[len - 1]! & 0x0f);
			return textOf(bytes);
		}
		case 'PD': {
			if (digits.length > len * 2 - 1) return null;
			const nibbles = [...digits.padStart(len * 2 - 1, '0')].map(Number);
			nibbles.push(value < 0n ? 0xd : 0xc);
			const bytes: number[] = [];
			for (let i = 0; i < nibbles.length; i += 2) bytes.push((nibbles[i]! << 4) | nibbles[i + 1]!);
			return textOf(bytes);
		}
		case 'BI':
		case 'FI': {
			const bits = BigInt(len * 8);
			const signed = fmt === 'FI';
			const min = signed ? -(1n << (bits - 1n)) : 0n;
			const max = signed ? (1n << (bits - 1n)) - 1n : (1n << bits) - 1n;
			if (value < min || value > max) return null;
			let v = value < 0n ? value + (1n << bits) : value;
			const bytes: number[] = [];
			for (let i = 0; i < len; i++) {
				bytes.unshift(Number(v & 0xffn));
				v >>= 8n;
			}
			return textOf(bytes);
		}
		case 'FS':
		case 'CSF': {
			const text = (value < 0n ? '-' : '') + digits;
			return text.length > len ? null : text.padStart(len, ' ');
		}
		default:
			return null;
	}
}

/** Byte-wise comparison (EBCDIC order for CH and BI, ASCII for AC). */
export function compareBytes(a: number[], b: number[]): number {
	const n = Math.min(a.length, b.length);
	for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
	return a.length - b.length;
}

/** Character codes as ASCII sees them, for AC fields. */
export function asciiOf(text: string): number[] {
	return [...text].map((c) => c.charCodeAt(0));
}

/** A comparable key: bytes for character and binary formats, a number otherwise. */
export type KeyValue = number[] | bigint;

export function keyOf(text: string, fmt: Format): KeyValue {
	if (fmt === 'AC') return asciiOf(text);
	if (fmt === 'CH' || fmt === 'BI') return bytesOf(text);
	return numberOf(text, fmt).value;
}

export function compareKeys(a: KeyValue, b: KeyValue): number {
	if (typeof a === 'bigint' && typeof b === 'bigint') return a < b ? -1 : a > b ? 1 : 0;
	return compareBytes(a as number[], b as number[]);
}
