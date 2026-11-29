import type { DataItem, Field, RecordLayout } from './types';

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

/** Lay out a 01/77 record: offsets, lengths and one field per elementary item. */
export function layoutRecord(record: DataItem): RecordLayout {
	const fields: Field[] = [];
	emit({ ...record, occurs: undefined }, 0, [], fields);
	return { name: record.name, length: itemLength(record), fields, item: record };
}
