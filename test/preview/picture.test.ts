import { describe, expect, it } from 'vitest';
import { formatAlnum, formatNumber, parseDecimal, parsePicture } from '../../src/preview/picture';
import type { Picture } from '../../src/preview/types';

const pic = (s: string) => { const p = parsePicture(s); if ('error' in p) throw new Error(p.error); return p as Picture; };
const num = (p: string, v: string, o?: Parameters<typeof formatNumber>[2]) => formatNumber(pic(p), parseDecimal(v)!, o);

describe('parsePicture', () => {
	it('measures pictures', () => {
		expect(pic('X(20)')).toMatchObject({ category: 'alphanumeric', length: 20 });
		expect(pic('A(3)')).toMatchObject({ category: 'alphabetic', length: 3 });
		expect(pic('S9(7)V99')).toMatchObject({ category: 'numeric', length: 9, intDigits: 7, fracDigits: 2, signed: true });
		expect(pic('$$,$$$,$$9.99-')).toMatchObject({ category: 'numeric-edited', length: 14, intDigits: 7, fracDigits: 2, signed: true });
		expect(pic('ZZ,ZZ9.99')).toMatchObject({ length: 9, intDigits: 5, fracDigits: 2, signed: false });
		expect(pic('99PPP')).toMatchObject({ length: 2, scale: 3 });
		expect(pic('XXBXX')).toMatchObject({ category: 'alphanumeric-edited', length: 5 });
		expect(pic('ZZZ9CR')).toMatchObject({ length: 6, signed: true });
		expect(pic('x(5)')).toMatchObject({ length: 5 });
	});
	it('rejects bad pictures', () => {
		expect('error' in parsePicture('9(')).toBe(true);
		expect('error' in parsePicture('XZ9')).toBe(true);
		expect('error' in parsePicture('')).toBe(true);
	});
});

describe('formatNumber', () => {
	it('edits like Enterprise COBOL', () => {
		expect(num('ZZ,ZZ9.99', '1234.5').text).toBe(' 1,234.50');
		expect(num('ZZ,ZZ9.99', '0').text).toBe('     0.00');
		expect(num('$$,$$$,$$9.99-', '9999999.99').text).toBe('$9,999,999.99 ');
		expect(num('$$,$$$,$$9.99-', '-9999999.99').text).toBe('$9,999,999.99-');
		expect(num('$$,$$$,$$9.99-', '1').text).toBe('        $1.00 ');
		expect(num('-ZZZ9', '-12').text).toBe('-  12');
		expect(num('----9', '-12').text).toBe('  -12');
		expect(num('+++9', '5').text).toBe('  +5');
		expect(num('ZZZ9CR', '-5').text).toBe('   5CR');
		expect(num('ZZZ9CR', '5').text).toBe('   5  ');
		expect(num('ZZZ9DB', '-5').text).toBe('   5DB');
		expect(num('***,**9.99', '12.3').text).toBe('*****12.30');
		expect(num('ZZZZ.ZZ', '0').text).toBe('       ');
		expect(num('ZZZ9.99', '0', { blankWhenZero: true }).text).toBe('       ');
		expect(num('99/99/99', '123199').text).toBe('12/31/99');
		expect(num('999B999', '123456').text).toBe('123 456');
		expect(num('9990', '123').text).toBe('1230');
	});
	it('formats unedited display numerics with IBM zoned signs', () => {
		expect(num('9(5)', '42').text).toBe('00042');
		expect(num('9V99', '1.5').text).toBe('150');
		expect(num('S9(3)', '-123').text).toBe('12L');
		expect(num('S9(3)', '123').text).toBe('12C');
		expect(num('S9(3)', '-120').text).toBe('12}');
		expect(num('S9(3)', '120').text).toBe('12{');
		expect(num('S9(3)', '-5', { signSeparate: 'trailing' }).text).toBe('005-');
		expect(num('S9(3)', '5', { signSeparate: 'leading' }).text).toBe('+005');
		expect(num('99PPP', '12000').text).toBe('12');
	});
	it('reports truncation', () => {
		expect(num('ZZ9', '1234')).toEqual({ text: '234', truncated: true });
		expect(num('9(3)V9', '12.34')).toEqual({ text: '0123', truncated: true });
		expect(num('ZZ9', '-5').truncated).toBe(false); // sign loss is not truncation
	});
});

describe('formatAlnum', () => {
	it('moves alphanumerics', () => {
		expect(formatAlnum(pic('X(5)'), 'AB')).toEqual({ text: 'AB   ', truncated: false });
		expect(formatAlnum(pic('X(5)'), 'ABCDEFG')).toEqual({ text: 'ABCDE', truncated: true });
		expect(formatAlnum(pic('X(5)'), 'AB', { justified: true }).text).toBe('   AB');
		expect(formatAlnum(pic('X(5)'), 'ABCDEFG', { justified: true }).text).toBe('CDEFG');
		expect(formatAlnum(pic('XXBXX'), 'ABCD').text).toBe('AB CD');
	});
});

describe('parseDecimal', () => {
	it('parses plain decimals only', () => {
		expect(parseDecimal('-1234.5')).toEqual({ negative: true, int: '1234', frac: '5' });
		expect(parseDecimal('.5')).toEqual({ negative: false, int: '', frac: '5' });
		expect(parseDecimal('1,234')).toBeNull();
		expect(parseDecimal('abc')).toBeNull();
	});
});

describe('review fixes', () => {
	it('keeps the decimal point when floating insertion is still pending', () => {
		expect(num('$$,$$$.99', '0.5').text).toBe('     $.50');
		expect(num('---.99', '-0.5').text).toBe('  -.50');
		expect(num('+++.99', '0.5').text).toBe('  +.50');
	});
	it('rejects invalid pictures', () => {
		expect('error' in parsePicture('9S9')).toBe(true);
		expect('error' in parsePicture('Z9Z')).toBe(true);
	});
	it('treats A with B as alphanumeric-edited', () => {
		expect(pic('AABAA').category).toBe('alphanumeric-edited');
		expect(formatAlnum(pic('AABAA'), 'ABCD').text).toBe('AB CD');
	});
});

describe('final review fixes', () => {
	it('stops zero suppression at the decimal point', () => {
		expect(num('ZZZ.ZZ', '0.05').text).toBe('   .05');
		expect(num('***.**', '0.05').text).toBe('***.05');
		expect(num('ZZ,ZZZ.ZZ', '0.01').text).toBe('      .01');
		expect(num('ZZZVZZ', '0.05').text).toBe('   05');
		expect(num('ZZZZ.ZZ', '0').text).toBe('       ');
	});
});

describe('floating insertion past the decimal point', () => {
	it('measures a picture where every digit position floats', () => {
		expect(pic('$$$.$$')).toMatchObject({ category: 'numeric-edited', length: 6, intDigits: 2, fracDigits: 2 });
		expect(pic('$$,$$$.$$')).toMatchObject({ length: 9, intDigits: 4, fracDigits: 2 });
		expect(pic('$$$V$$')).toMatchObject({ length: 5, intDigits: 2, fracDigits: 2 });
		expect(pic('---.--')).toMatchObject({ length: 6, intDigits: 2, fracDigits: 2, signed: true });
	});

	it('edits like any floating string, printing fraction digits', () => {
		expect(num('$$$.$$', '12.34').text).toBe('$12.34');
		expect(num('$$$.$$', '1.5').text).toBe(' $1.50');
		expect(num('$$$.$$', '0.05').text).toBe('  $.05');
		expect(num('$$,$$$.$$', '1234.5').text).toBe('$1,234.50');
		expect(num('---.--', '-0.5').text).toBe('  -.50');
		expect(num('+++.++', '3').text).toBe(' +3.00');
		expect(num('$$$V$$', '0.05').text).toBe('  $05');
	});

	it('blanks the whole field for zero', () => {
		expect(num('$$$.$$', '0').text).toBe('      ');
		expect(num('---.--', '-0').text).toBe('      ');
	});

	it('still rejects a float past the point when other digit positions exist', () => {
		expect('error' in parsePicture('$$9.$$')).toBe(true);
		expect('error' in parsePicture('ZZ.$$')).toBe(true);
		expect(parsePicture('$$$.$9')).toMatchObject({ error: expect.stringContaining('every digit position') });
		expect(parsePicture('99.$$')).toMatchObject({ error: expect.stringContaining('start before') });
	});

	it('rejects a float that starts after the point, or a second float', () => {
		expect(parsePicture('.$$')).toMatchObject({ error: expect.stringContaining('start before') });
		expect(parsePicture('V$$')).toMatchObject({ error: expect.stringContaining('start before') });
		expect('error' in parsePicture('$$$.--')).toBe(true);
		expect(parsePicture('$$9--')).toMatchObject({ error: expect.stringContaining('only one floating string') });
	});

	it('keeps a fixed trailing sign after a float past the point', () => {
		expect(pic('$$$.$$CR')).toMatchObject({ length: 8, intDigits: 2, fracDigits: 2, signed: true });
		expect(num('$$$.$$CR', '-1.5').text).toBe(' $1.50CR');
		expect(num('$$$.$$-', '1.5').text).toBe(' $1.50 ');
	});
});

describe('review fixes (security: picture expansion)', () => {
	it('refuses a PICTURE that expands past 32,767 positions', () => {
		const start = Date.now();
		expect(parsePicture('X(32767)'.repeat(200))).toMatchObject({ error: 'PICTURE is longer than 32,767 positions' });
		expect(Date.now() - start).toBeLessThan(200);
		expect('error' in parsePicture('X(32767)')).toBe(false);
	});
});
