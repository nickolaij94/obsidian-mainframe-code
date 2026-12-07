import type { FieldInfo, RecordLine, SortPreviewModel } from '../sort/model';
import { isSortModel, type PanelModel } from './build';
import type { PreviewModel } from './model';

/** Colour slots for marked fields (styles.css: .mfc-pv-f0 … .mfc-pv-f5). */
const FIELD_COLOURS = 6;

const fieldClass = (field: number) => `mfc-pv-f${field % FIELD_COLOURS}`;

/** Build the preview panel for a model. Detached: the caller inserts it. */
export function renderPanel(model: PanelModel): HTMLElement {
	return isSortModel(model) ? renderSortPanel(model) : renderLayoutPanel(model);
}

/** Index where a line's trailing blanks start. A loop, not / +$/: that regex is quadratic on a long run of spaces. */
function padStart(line: string): number {
	let end = line.length;
	while (end > 0 && line[end - 1] === ' ') end--;
	return end;
}

function renderLayoutPanel(model: PreviewModel): HTMLElement {
	const panel = createDiv({ cls: 'mfc-preview' });
	for (const section of model.sections) {
		panel.createDiv({ cls: 'mfc-pv-label', text: `${section.record} · ${section.length} bytes` });
		panel.createDiv({ cls: 'mfc-pv-ruler', text: section.ruler });
		for (const line of section.lines) {
			const row = panel.createDiv({ cls: 'mfc-pv-line' });
			const end = padStart(line);
			const body = line.slice(0, end);
			if (body) row.createSpan({ text: body });
			if (body.length < line.length) row.createSpan({ cls: 'mfc-pv-pad', text: line.slice(body.length) });
		}
	}
	for (const warning of model.warnings) panel.createDiv({ cls: 'mfc-pv-warn', text: `⚠ ${warning}` });
	for (const note of model.notes) panel.createDiv({ cls: 'mfc-pv-note', text: note });
	return panel;
}

/** One record: marked fields as coloured spans, trailing blanks as padding. */
function renderRecord(row: HTMLElement, line: RecordLine, fields: FieldInfo[]) {
	const text = line.text;
	const end = padStart(text);
	const cuts = new Set([0, end, text.length]);
	for (const m of line.marks) {
		cuts.add(m.start);
		cuts.add(m.end);
	}
	const points = [...cuts].sort((a, b) => a - b);
	for (let k = 0; k + 1 < points.length; k++) {
		const from = points[k]!;
		const to = points[k + 1]!;
		if (to <= from) continue;
		const piece = text.slice(from, to);
		const over = line.marks.filter((m) => m.start <= from && m.end >= to);
		if (over.length > 0) {
			const span = row.createSpan({ cls: fieldClass(over[0]!.field), text: piece });
			span.setAttribute('title', over.map((m) => `${fields[m.field]?.role ?? ''} (${fields[m.field]?.spec ?? ''})`).join('\n'));
		} else if (from >= end) row.createSpan({ cls: 'mfc-pv-pad', text: piece });
		else row.createSpan({ text: piece });
	}
}

function renderSortPanel(model: SortPreviewModel): HTMLElement {
	const panel = createDiv({ cls: ['mfc-preview', 'mfc-sort-preview'] });
	for (const step of model.steps) {
		if (step.title) panel.createDiv({ cls: 'mfc-pv-step', text: step.title });
		for (const section of step.sections) {
			panel.createDiv({ cls: 'mfc-pv-label', text: section.label });
			panel.createDiv({ cls: 'mfc-pv-ruler', text: section.ruler });
			for (const line of section.lines) {
				const row = panel.createDiv({ cls: 'mfc-pv-line' });
				if (line.dropped) {
					row.addClass('mfc-pv-dropped');
					row.setAttribute('title', line.dropped);
				}
				renderRecord(row, line, section.fields);
			}
			if (section.fields.length > 0) {
				const legend = panel.createDiv({ cls: 'mfc-pv-fields' });
				section.fields.forEach((f, i) => {
					const item = legend.createDiv({ cls: 'mfc-pv-field' });
					item.createSpan({ cls: ['mfc-pv-swatch', fieldClass(i)], text: f.spec });
					item.createSpan({ text: ` ${f.role} · ${f.detail}` });
				});
			}
			if (section.table) {
				const [header, ...rows] = section.table;
				const table = panel.createEl('table', { cls: 'mfc-pv-table' });
				const head = table.createEl('thead').createEl('tr');
				header?.forEach((cell, i) => {
					const th = head.createEl('th', { text: cell });
					// Columns 1 to fields.length are the marked fields.
					if (i > 0 && i <= section.fields.length) th.addClass(fieldClass(i - 1));
				});
				const body = table.createEl('tbody');
				for (const cells of rows) {
					const tr = body.createEl('tr');
					for (const cell of cells) tr.createEl('td', { text: cell });
				}
			}
		}
	}
	for (const warning of model.warnings) panel.createDiv({ cls: 'mfc-pv-warn', text: `⚠ ${warning}` });
	for (const note of model.notes) panel.createDiv({ cls: 'mfc-pv-note', text: note });
	return panel;
}
