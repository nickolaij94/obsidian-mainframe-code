import { makeRuler } from '../ruler';
import { layoutRecord } from './layout';
import { parseDataItems } from './parse';
import { generatedRowCount, parseSampleBlock, renderLine } from './samples';
import { extractSource } from './source';
import { tokenize } from './tokenize';
import type { DataItem, RecordLayout, Warning } from './types';

export interface PreviewSection {
	record: string;
	length: number;
	ruler: string;
	lines: string[];
}

export interface PreviewModel {
	sections: PreviewSection[];
	warnings: string[];
	notes: string[];
}

export interface PreviewInput {
	code: string;
	format: 'fixed' | 'free';
	names?: string[];
	sample?: string;
	extraSample?: boolean;
}

const MAX_LINES = 5000;

/** Work allowed per block: about six records of the largest size, or 200,000 printed characters. */
const BLOCK_BUDGET = 200_000;

/** Warnings listed under a panel; the rest are counted. */
const MAX_WARNINGS = 200;

const formatWarning = (w: Warning): string => (w.line === undefined ? w.message : `Line ${w.line}: ${w.message}`);

/** Sample block warnings carry their own "Line N: " prefix; show them as "Sample line N: ". */
const formatSampleWarning = (w: Warning): string => {
	const message = w.message.replace(/^Line \d+: /, '');
	return w.line === undefined ? message : `Sample line ${w.line}: ${message}`;
};

/** True when the record has numeric-edited or FILLER VALUE fields and every field is DISPLAY. */
function looksLikePrintLine(layout: RecordLayout): boolean {
	const fields = layout.fields;
	if (!fields.every((f) => f.item.usage === 'display')) return false;
	return fields.some(
		(f) => f.item.picture?.category === 'numeric-edited' || (f.name === 'FILLER' && f.item.value !== undefined),
	);
}

export function buildPreview(input: PreviewInput): PreviewModel {
	const model: PreviewModel = { sections: [], warnings: [], notes: [] };
	if (input.code.split(/\r?\n/).length > MAX_LINES) {
		model.notes.push('Too large to preview (over 5,000 lines)');
		return model;
	}

	// A Set keeps this linear; past MAX_WARNINGS only a count is kept.
	const messages = new Set<string>();
	const hidden = new Set<string>();
	const add = (text: string) => {
		if (messages.has(text)) return;
		if (messages.size < MAX_WARNINGS) messages.add(text);
		else hidden.add(text);
	};

	const source = extractSource(input.code, input.format);
	source.warnings.forEach((w) => add(formatWarning(w)));
	const parsed = parseDataItems(tokenize(source.lines));
	parsed.warnings.forEach((w) => add(formatWarning(w)));

	// One budget for the whole block: laying out records and rendering rows
	// both draw on it, so no block (many records, many sample rows) can make
	// the panel slow. Each draw is at most one record's worth.
	let budget = BLOCK_BUDGET;
	let cutShort = false;
	const spend = (cost: number): boolean => {
		if (budget < cost) {
			cutShort = true;
			return false;
		}
		budget -= cost;
		return true;
	};

	const layouts = new Map<DataItem, RecordLayout>();
	const layoutOf = (record: DataItem): RecordLayout => {
		let l = layouts.get(record);
		if (!l) {
			if (budget <= 0) {
				cutShort = true;
				return { name: record.name, length: 0, fields: [], item: record, warnings: [], tooLarge: true };
			}
			l = layoutRecord(record);
			spend(Math.min(budget, l.fields.length + 1));
			layouts.set(record, l);
		}
		return l;
	};
	/** Rendering a row costs its length or its field count, whichever is larger. */
	const rowCost = (l: RecordLayout) => Math.max(1, l.length, l.fields.length);
	const byName = (name: string): DataItem | undefined => parsed.records.find((r) => r.name === name);
	const lineWarnings: Warning[][] = [];

	const section = (layout: RecordLayout, lines: string[]): PreviewSection => ({
		record: layout.name,
		length: layout.length,
		ruler: makeRuler(layout.length),
		lines,
	});
	const render = (layout: RecordLayout, variant: number, values?: ReadonlyMap<string, string>): string => {
		const r = renderLine(layout, variant, values);
		lineWarnings.push(r.warnings);
		return r.text;
	};

	if (input.sample !== undefined) {
		const sample = parseSampleBlock(input.sample);
		sample.warnings.forEach((w) => add(formatSampleWarning(w)));
		if (input.extraSample) add('Only the first cobol-sample block is used');
		const used = new Set<RecordLayout>();
		let last: PreviewSection | undefined;
		for (const row of sample.rows) {
			const record = byName(row.record);
			if (!record) {
				add(`Sample line ${row.line}: no record ${row.record}`);
				continue;
			}
			const layout = layoutOf(record);
			used.add(layout);
			if (layout.tooLarge) continue;
			// Each key given in the row is looked up and may warn: charge it too.
			if (!spend(rowCost(layout) + (row.values?.size ?? 0))) break;
			const text = render(layout, 0, row.values);
			if (last && last.record === layout.name) last.lines.push(text);
			else {
				last = section(layout, [text]);
				model.sections.push(last);
			}
		}
		used.forEach((l) => l.warnings.forEach((w) => add(formatWarning(w))));
		if (input.names?.length) model.notes.push('preview= list ignored: the sample block decides which records show');
	} else {
		const chosen: DataItem[] = [];
		let skipped = 0;
		if (input.names?.length) {
			for (const name of input.names) {
				const record = byName(name);
				if (record) chosen.push(record);
				else add(`preview=: no record ${name}`);
			}
		} else {
			for (const record of parsed.records) {
				if (record.section !== 'working-storage' && record.section !== 'file' && record.section !== 'none') continue;
				const layout = layoutOf(record);
				if (layout.tooLarge) layout.warnings.forEach((w) => add(formatWarning(w)));
				else if (looksLikePrintLine(layout)) chosen.push(record);
				else skipped++;
			}
		}
		for (const record of chosen) {
			const layout = layoutOf(record);
			layout.warnings.forEach((w) => add(formatWarning(w)));
			if (layout.tooLarge) continue;
			const count = generatedRowCount(layout);
			const lines: string[] = [];
			for (let v = 0; v < count && spend(rowCost(layout)); v++) lines.push(render(layout, v));
			if (lines.length) model.sections.push(section(layout, lines));
		}
		if (skipped > 0) {
			model.notes.push(skipped === 1 ? '1 record skipped: not a print line' : `${skipped} records skipped: not print lines`);
		}
	}

	lineWarnings.flat().forEach((w) => add(formatWarning(w)));
	model.warnings = [...messages];
	if (hidden.size > 0) model.warnings.push(`…and ${hidden.size.toLocaleString('en-US')} more warnings`);
	if (cutShort) model.notes.push('Preview cut short: this block prints too much to show in full');
	if (!model.sections.length && !model.notes.length) model.notes.push('No print lines found');
	return model;
}
