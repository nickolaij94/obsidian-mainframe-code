import type { Decimal, Picture, PictureCategory } from './types';

const MAX_REPEAT = 32767;
const VALID = new Set('AX9Z*B0/,.+-$SVP');
const INSERTION = new Set([',', 'B', '0', '/']);
/** Symbols a floating string may run through. */
const IN_FLOAT = new Set([...INSERTION, '.', 'V']);
const NUMERIC_EDIT = new Set(['Z', '*', '+', '-', '$', ',', '.', 'CR', 'DB']);
const POSITIVE_ZONE = '{ABCDEFGHI';
const NEGATIVE_ZONE = '}JKLMNOPQR';

type Role =
	| { kind: 'nine' | 'z' | 'star' | 'point' | 'skip' }
	| { kind: 'ins' | 'fixed' | 'fins' | 'fdig' | 'cr'; ch: string };

/** Assigns each picture symbol its editing role. */
function rolesOf(symbols: string[]): Role[] {
	const roles: Role[] = [];
	symbols.forEach((s, i) => {
		if (s === '9') roles.push({ kind: 'nine' });
		else if (s === 'Z') roles.push({ kind: 'z' });
		else if (s === '*') roles.push({ kind: 'star' });
		else if (s === '.') roles.push({ kind: 'point' });
		else if (s === 'S' || s === 'V' || s === 'P') roles.push({ kind: 'skip' });
		else if (INSERTION.has(s)) roles.push({ kind: 'ins', ch: s });
		else if (s === 'CR' || s === 'DB') roles.push({ kind: 'cr', ch: s });
		else if (s === '$' || s === '+' || s === '-') {
			// A repeated floating symbol: the first is insertion-only, the rest are digit positions.
			// The string may run through insertion characters and the decimal point.
			let j = i - 1;
			while (j >= 0 && IN_FLOAT.has(symbols[j]!)) j--;
			const prev = j >= 0 ? roles[j] : undefined;
			let k = i + 1;
			while (k < symbols.length && IN_FLOAT.has(symbols[k]!)) k++;
			if (prev && (prev.kind === 'fins' || prev.kind === 'fdig') && symbols[j] === s) {
				roles.push({ kind: 'fdig', ch: s });
			} else if (symbols[k] === s) roles.push({ kind: 'fins', ch: s });
			else roles.push({ kind: 'fixed', ch: s });
		} else roles.push({ kind: 'ins', ch: s }); // A and X: data positions in alphanumeric pictures
	});
	return roles;
}

function expand(pic: string): string[] | { error: string } {
	const out: string[] = [];
	let i = 0;
	while (i < pic.length) {
		const c = pic[i]!.toUpperCase();
		let sym = c;
		i++;
		if ((c === 'C' && pic[i]?.toUpperCase() === 'R') || (c === 'D' && pic[i]?.toUpperCase() === 'B')) {
			sym = c + pic[i]!.toUpperCase();
			i++;
		} else if (!VALID.has(c)) return { error: `Invalid character "${pic[i - 1]}" in PICTURE` };
		let count = 1;
		if (pic[i] === '(') {
			const close = pic.indexOf(')', i);
			const digits = close < 0 ? '' : pic.slice(i + 1, close);
			if (!/^\d+$/.test(digits)) return { error: 'Malformed repeat count in PICTURE' };
			count = Number(digits);
			if (count < 1 || count > MAX_REPEAT) return { error: 'Repeat count out of range in PICTURE' };
			if (sym.length > 1) return { error: `${sym} cannot have a repeat count` };
			i = close + 1;
		}
		if (out.length + count > MAX_REPEAT) return { error: 'PICTURE is longer than 32,767 positions' };
		for (let n = 0; n < count; n++) out.push(sym);
	}
	return out;
}

/** Upper bound of the positions a PICTURE expands to, without expanding it. */
export function pictureSize(pic: string): number {
	let size = pic.length;
	for (const m of pic.matchAll(/\((\d{1,9})\)/g)) size += Number(m[1]);
	return size;
}

export function parsePicture(pic: string): Picture | { error: string } {
	const source = pic.trim();
	if (!source) return { error: 'Empty PICTURE' };
	const symbols = expand(source);
	if ('error' in symbols) return symbols;

	const has = (s: string) => symbols.includes(s);
	const hasX = has('X');
	const hasA = has('A');
	const has9 = has('9');
	const hasNumericEdit = symbols.some((s) => NUMERIC_EDIT.has(s));
	const hasSvp = has('S') || has('V') || has('P');
	const hasInsertion = has('B') || has('0') || has('/');

	let scale = 0;
	while (symbols[symbols.length - 1 - scale] === 'P') scale++;
	if (symbols.slice(0, symbols.length - scale).includes('P')) {
		return { error: 'P is only supported at the end of a PICTURE' };
	}
	if (symbols.filter((s) => s === '.' || s === 'V').length > 1) {
		return { error: 'PICTURE has more than one decimal point' };
	}

	let category: PictureCategory;
	if (hasNumericEdit || hasSvp) {
		if (hasX || hasA) return { error: 'PICTURE mixes alphabetic and numeric symbols' };
		category = hasNumericEdit || hasInsertion ? 'numeric-edited' : 'numeric';
	} else if (hasX) {
		category = hasInsertion ? 'alphanumeric-edited' : 'alphanumeric';
	} else if (hasA) {
		if (hasInsertion) category = 'alphanumeric-edited';
		else category = has9 ? 'alphanumeric' : 'alphabetic';
	} else category = hasInsertion ? 'numeric-edited' : 'numeric';

	if (symbols.indexOf('S') > 0 || symbols.indexOf('S') !== symbols.lastIndexOf('S')) {
		return { error: 'S must be the first symbol of a PICTURE' };
	}
	const roles = rolesOf(symbols);
	// IBM: a floating string may continue past the decimal point only when
	// it represents every digit position in the PICTURE.
	const allFloat = !roles.some((r) => r.kind === 'nine' || r.kind === 'z' || r.kind === 'star');
	let seenNine = false;
	let seenPoint = false;
	let seenFloat = false;
	for (const [i, role] of roles.entries()) {
		if (symbols[i] === '.' || symbols[i] === 'V') seenPoint = true;
		if (role.kind === 'nine') seenNine = true;
		if ((role.kind === 'z' || role.kind === 'star') && seenNine) {
			return { error: 'Z or * cannot follow 9 in a PICTURE' };
		}
		if (role.kind === 'fins' && seenPoint) {
			return { error: 'A floating string must start before the decimal point' };
		}
		if (role.kind === 'fins') {
			if (seenFloat) return { error: 'A PICTURE can have only one floating string' };
			seenFloat = true;
		}
		if (role.kind === 'fdig' && seenPoint && !allFloat) {
			return {
				error: 'A floating string can continue past the decimal point only if it fills every digit position',
			};
		}
	}
	let intDigits = 0;
	let fracDigits = 0;
	let afterPoint = false;
	let length = 0;
	symbols.forEach((s, i) => {
		if (s === '.' || s === 'V') afterPoint = true;
		if (s === 'CR' || s === 'DB') length += 2;
		else if (s !== 'V' && s !== 'S' && s !== 'P') length++;
		const kind = roles[i]!.kind;
		if (kind === 'nine' || kind === 'z' || kind === 'star' || kind === 'fdig') {
			if (afterPoint) fracDigits++;
			else intDigits++;
		}
	});
	if (category.startsWith('numeric') && intDigits + fracDigits === 0) {
		return { error: 'Numeric PICTURE has no digit positions' };
	}
	const signed = has('S') || has('+') || has('-') || has('CR') || has('DB');
	return { source, category, length, intDigits, fracDigits, signed, scale, symbols };
}

export function parseDecimal(text: string): Decimal | null {
	const m = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(text.trim());
	if (!m) return null;
	const int = m[2] ?? '';
	const frac = m[3] ?? '';
	if (!int && !frac) return null;
	return { negative: m[1] === '-', int, frac };
}

/** Aligns a value on the decimal point into the picture's digit slots. */
function align(pic: Picture, value: Decimal): { digits: string[]; truncated: boolean; zero: boolean } {
	let int = value.int;
	let lost = false;
	if (pic.scale > 0) {
		// Trailing P positions are implied zeros: the stored value is the integer divided by 10^scale.
		int = int.padStart(pic.scale, '0');
		lost = /[1-9]/.test(int.slice(int.length - pic.scale));
		int = int.slice(0, int.length - pic.scale);
	}
	int = int.padStart(pic.intDigits, '0');
	const cut = int.length - pic.intDigits;
	lost ||= /[1-9]/.test(int.slice(0, cut));
	const frac = value.frac.padEnd(pic.fracDigits, '0');
	lost ||= /[1-9]/.test(frac.slice(pic.fracDigits));
	const digits = (int.slice(cut) + frac.slice(0, pic.fracDigits)).split('');
	return { digits, truncated: lost, zero: !digits.some((d) => d !== '0') };
}

export function formatNumber(
	pic: Picture,
	value: Decimal,
	opts: { blankWhenZero?: boolean; signSeparate?: 'leading' | 'trailing' } = {},
): { text: string; truncated: boolean } {
	const { digits, truncated, zero } = align(pic, value);
	const negative = value.negative && !zero;

	if (pic.category !== 'numeric-edited') {
		if (opts.blankWhenZero && zero) return { text: ' '.repeat(pic.length), truncated };
		let text = digits.join('');
		if (pic.signed && opts.signSeparate) {
			const sign = negative ? '-' : '+';
			text = opts.signSeparate === 'leading' ? sign + text : text + sign;
		} else if (pic.signed) {
			const zone = negative ? NEGATIVE_ZONE : POSITIVE_ZONE;
			text = text.slice(0, -1) + zone[Number(text.slice(-1))];
		}
		return { text, truncated };
	}
	return { text: editNumber(pic, digits, negative, zero, opts.blankWhenZero === true), truncated };
}

function editNumber(pic: Picture, digits: string[], negative: boolean, zero: boolean, blankWhenZero: boolean): string {
	const roles = rolesOf(pic.symbols);
	const fill = roles.some((r) => r.kind === 'star') ? '*' : ' ';

	if (blankWhenZero && zero) return ' '.repeat(pic.length);
	// A zero value in a picture with no 9 positions blanks the whole field (a '*' picture keeps the point).
	if (zero && !roles.some((r) => r.kind === 'nine')) {
		return roles.map((r) => (r.kind === 'point' && fill === '*' ? '.' : r.kind === 'skip' ? '' : r.kind === 'cr' ? fill + fill : fill)).join('');
	}

	const first = roles.find((r) => r.kind === 'nine' || r.kind === 'z' || r.kind === 'star' || r.kind === 'fins' || r.kind === 'fdig');
	let suppressing = first !== undefined && first.kind !== 'nine';
	let float: string | null = null;
	const out: string[] = [];
	// The floating character goes immediately left of the first significant digit.
	const placeFloat = () => {
		if (float !== null && out.length > 0) out[out.length - 1] = float;
		float = null;
	};
	const signChar = (ch: string) => (ch === '$' ? '$' : negative ? '-' : ch === '+' ? '+' : ' ');
	let k = 0;
	roles.forEach((role, i) => {
		switch (role.kind) {
			case 'skip':
				// V is an assumed decimal point: suppression stops there, as at '.'.
				if (pic.symbols[i] === 'V') {
					if (suppressing) placeFloat();
					suppressing = false;
				}
				break;
			case 'point':
				placeFloat(); // all-zero integer part: the float sits just left of the point
				suppressing = false; // zero suppression never continues past the decimal point
				out.push('.');
				break;
			case 'ins':
				out.push(suppressing ? fill : role.ch === 'B' ? ' ' : role.ch);
				break;
			case 'fixed':
				out.push(signChar(role.ch));
				break;
			case 'cr':
				out.push(negative ? role.ch : '  ');
				break;
			case 'fins':
				out.push(fill);
				float = signChar(role.ch);
				break;
			case 'nine':
				if (suppressing) placeFloat();
				suppressing = false;
				out.push(digits[k++]!);
				break;
			default: {
				const d = digits[k++]!;
				if (suppressing && d === '0') out.push(fill);
				else {
					if (suppressing && role.kind === 'fdig') placeFloat();
					suppressing = false;
					out.push(d);
				}
			}
		}
	});
	return out.join('');
}

export function formatAlnum(
	pic: Picture,
	text: string,
	opts: { justified?: boolean } = {},
): { text: string; truncated: boolean } {
	if (pic.category === 'alphanumeric-edited') {
		const slots = pic.symbols.filter((s) => s !== 'B' && s !== '0' && s !== '/').length;
		let n = 0;
		const out = pic.symbols
			.map((s) => (s === 'B' ? ' ' : s === '0' || s === '/' ? s : (text[n++] ?? ' ')))
			.join('');
		return { text: out, truncated: text.length > slots };
	}
	const len = pic.length;
	if (text.length > len) {
		return { text: opts.justified ? text.slice(text.length - len) : text.slice(0, len), truncated: true };
	}
	return { text: opts.justified ? text.padStart(len) : text.padEnd(len), truncated: false };
}
