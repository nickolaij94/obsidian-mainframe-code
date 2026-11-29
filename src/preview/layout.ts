import type { DataItem, Field, RecordLayout, Warning } from './types';

/** Storage length in bytes of an elementary item, from its picture and usage. */
export function usageLength(item: DataItem): number {
	const pic = item.picture;
	const digits = pic ? pic.intDigits + pic.fracDigits : 0;
	switch (item.usage) {
		case 'display':
			return pic ? pic.length + (item.signSeparate ? 1 : 0) : 0;
		case 'comp':
		case 'comp-5':
			if (digits <= 0) return 0;
			if (digits <= 4) return 2;
			return digits <= 9 ? 4 : 8;
		case 'comp-3':
			return digits > 0 ? Math.ceil((digits + 1) / 2) : 0;
		case 'comp-1':
		case 'pointer':
		case 'index':
			return 4;
		case 'comp-2':
			return 8;
	}
}

const isLeaf = (item: DataItem): boolean => item.children.length === 0;

const layoutChildren = (item: DataItem): DataItem[] => item.children.filter((c) => !c.redefines);

/** Length of one occurrence of the item. */
function itemLength(item: DataItem): number {
	return isLeaf(item) ? usageLength(item) : groupLength(item);
}

function groupLength(item: DataItem): number {
	let total = 0;
	for (const child of layoutChildren(item)) total += itemLength(child) * (child.occurs ?? 1);
	return total;
}

function emit(item: DataItem, offset: number, indices: number[], out: Field[]): void {
	const count = item.occurs ?? 1;
	const length = itemLength(item);
	const whole = isLeaf(item) || item.value !== undefined;
	for (let i = 1; i <= count; i++) {
		const idx = item.occurs === undefined ? indices : [...indices, i];
		const base = offset + (i - 1) * length;
		if (whole) {
			out.push({
				path: idx.length > 0 ? `${item.name}(${idx.join(',')})` : item.name,
				name: item.name,
				offset: base,
				length,
				item,
				groupValue: !isLeaf(item),
			});
		} else {
			let pos = base;
			for (const child of layoutChildren(item)) {
				emit(child, pos, idx, out);
				pos += itemLength(child) * (child.occurs ?? 1);
			}
		}
	}
}

/**
 * The longest record the preview lays out, in bytes and in fields: the
 * largest QSAM record IBM allows. Nested OCCURS can otherwise ask for
 * billions of fields and hang the app.
 */
export const MAX_RECORD = 32760;

/** Fields `emit` would produce for the item, all occurrences included. */
function fieldCount(item: DataItem): number {
	const count = item.occurs ?? 1;
	if (isLeaf(item) || item.value !== undefined) return count;
	let total = 0;
	for (const child of layoutChildren(item)) total += fieldCount(child);
	return count * total;
}

const thousands = (n: number) => n.toLocaleString('en-US');

/** Lay out a 01/77 record: offsets, lengths and one field per elementary item. */
export function layoutRecord(record: DataItem): RecordLayout {
	const fields: Field[] = [];
	const warnings: Warning[] = [];
	const top = { ...record, occurs: undefined };
	const length = itemLength(record);
	const tooLong = length > MAX_RECORD;
	if (tooLong || fieldCount(top) > MAX_RECORD) {
		const message = tooLong
			? `${record.name}: ${thousands(length)} bytes is more than a record can hold (${thousands(MAX_RECORD)}); not shown`
			: `${record.name}: more than ${thousands(MAX_RECORD)} fields; not shown`;
		return { name: record.name, length, fields, item: record, warnings: [{ message, line: record.line }], tooLarge: true };
	}
	emit(top, 0, [], fields);
	check(record, warnings);
	return { name: record.name, length, fields, item: record, warnings };
}

const span = (item: DataItem): number => itemLength(item) * (item.occurs ?? 1);

/** Collect warnings for the items that are laid out. */
function check(item: DataItem, out: Warning[]): void {
	if (isLeaf(item)) {
		const pic = item.picture;
		const usage = item.usage.toUpperCase();
		if (item.usage !== 'display' && pic && pic.scale > 0) {
			out.push({
				message: `${item.name}: size of USAGE ${usage} with P scaling may differ`,
				line: item.line,
			});
		}
		if ((item.usage === 'comp' || item.usage === 'comp-5') && pic && pic.intDigits + pic.fracDigits > 18) {
			out.push({
				message: `${item.name}: more than 18 digits in USAGE ${usage}; size shown as 8 bytes`,
				line: item.line,
			});
		}
		return;
	}
	if (item.value) return;
	const seen: DataItem[] = [];
	for (const child of item.children) {
		if (child.redefines) {
			const target = seen.find((s) => s.name === child.redefines);
			if (target && span(child) > span(target)) {
				out.push({
					message: `${child.name}: REDEFINES is larger than ${target.name} (${span(child)} > ${span(target)} bytes)`,
					line: child.line,
				});
			}
			continue;
		}
		seen.push(child);
		check(child, out);
	}
}
