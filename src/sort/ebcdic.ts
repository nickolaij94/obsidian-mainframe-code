/**
 * EBCDIC code page 037, the bytes z/OS stores for the characters typed in a
 * record. DFSORT compares CH fields byte by byte in this order (blank,
 * punctuation, lowercase, uppercase, digits), and reads ZD and PD fields
 * from these bytes.
 *
 * A byte with no printable character here (from X'..' constants, binary
 * zeros, packed sums) is kept in a record as the private-use character
 * U+E000 + byte, and shown as `·`.
 */

const RAW_BASE = 0xe000;

const BYTE_OF = new Map<number, number>();
const CHAR_OF = new Map<number, string>();

function map(ch: string, byte: number) {
	BYTE_OF.set(ch.charCodeAt(0), byte);
	CHAR_OF.set(byte, ch);
}

const PUNCTUATION: [string, number][] = [
	[' ', 0x40],
	['¢', 0x4a],
	['.', 0x4b],
	['<', 0x4c],
	['(', 0x4d],
	['+', 0x4e],
	['|', 0x4f],
	['&', 0x50],
	['!', 0x5a],
	['$', 0x5b],
	['*', 0x5c],
	[')', 0x5d],
	[';', 0x5e],
	['¬', 0x5f],
	['-', 0x60],
	['/', 0x61],
	[',', 0x6b],
	['%', 0x6c],
	['_', 0x6d],
	['>', 0x6e],
	['?', 0x6f],
	['`', 0x79],
	[':', 0x7a],
	['#', 0x7b],
	['@', 0x7c],
	["'", 0x7d],
	['=', 0x7e],
	['"', 0x7f],
	['~', 0xa1],
	['^', 0xb0],
	['[', 0xba],
	[']', 0xbb],
	['{', 0xc0],
	['}', 0xd0],
	['\\', 0xe0],
];
for (const [ch, byte] of PUNCTUATION) map(ch, byte);
for (let i = 0; i < 10; i++) map(String(i), 0xf0 + i);
const LETTERS: [string, number][] = [
	['abcdefghi', 0x81],
	['jklmnopqr', 0x91],
	['stuvwxyz', 0xa2],
];
for (const [run, start] of LETTERS) {
	for (let i = 0; i < run.length; i++) {
		map(run[i]!, start + i);
		map(run[i]!.toUpperCase(), start + 0x40 + i);
	}
}

/** Byte for one character, or -1 when code page 037 has no such character here. */
export function toEbcdic(ch: string): number {
	const code = ch.charCodeAt(0);
	if (code >= RAW_BASE && code <= RAW_BASE + 0xff) return code - RAW_BASE;
	return BYTE_OF.get(code) ?? -1;
}

/** The character for a byte: printable, or the private-use stand-in. */
export function fromEbcdic(byte: number): string {
	return CHAR_OF.get(byte) ?? String.fromCharCode(RAW_BASE + byte);
}

/** Bytes of a record; unknown characters count as X'3F' (substitute). */
export function bytesOf(text: string): number[] {
	const out: number[] = [];
	for (const ch of text) {
		const b = toEbcdic(ch);
		out.push(b < 0 ? 0x3f : b);
	}
	return out;
}

export function textOf(bytes: number[]): string {
	return bytes.map(fromEbcdic).join('');
}

/** First character of `text` that has no byte in this table, or null. */
export function unknownChar(text: string): string | null {
	for (const ch of text) if (toEbcdic(ch) < 0) return ch;
	return null;
}

/** Text for display: stand-ins for unprintable bytes become `·`. */
export function display(text: string): string {
	let out = '';
	for (const ch of text) {
		const code = ch.charCodeAt(0);
		out += code >= RAW_BASE && code <= RAW_BASE + 0xff ? '·' : ch;
	}
	return out;
}

/** Hex digits to bytes, or null when the digit count is odd or a digit is not hex. */
export function hexBytes(hex: string): number[] | null {
	if (hex.length % 2 !== 0 || !/^[0-9A-Fa-f]*$/.test(hex)) return null;
	const out: number[] = [];
	for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
	return out;
}
