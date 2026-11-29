/** ISPF-style column ruler: `----+----1----+----2`. */
export function makeRuler(width: number): string {
	let out = '';
	for (let i = 1; i <= width; i++) {
		out += i % 10 === 0 ? String(Math.floor(i / 10) % 10) : i % 5 === 0 ? '+' : '-';
	}
	return out;
}
