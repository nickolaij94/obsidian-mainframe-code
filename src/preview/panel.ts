import type { PreviewModel } from './model';

/** Build the preview panel for a model. Detached: the caller inserts it. */
export function renderPanel(model: PreviewModel): HTMLElement {
	const panel = createDiv({ cls: 'mfc-preview' });
	for (const section of model.sections) {
		panel.createDiv({ cls: 'mfc-pv-label', text: `${section.record} · ${section.length} bytes` });
		panel.createDiv({ cls: 'mfc-pv-ruler', text: section.ruler });
		for (const line of section.lines) {
			const row = panel.createDiv({ cls: 'mfc-pv-line' });
			const body = line.replace(/ +$/, '');
			if (body) row.createSpan({ text: body });
			if (body.length < line.length) row.createSpan({ cls: 'mfc-pv-pad', text: line.slice(body.length) });
		}
	}
	for (const warning of model.warnings) panel.createDiv({ cls: 'mfc-pv-warn', text: `⚠ ${warning}` });
	for (const note of model.notes) panel.createDiv({ cls: 'mfc-pv-note', text: note });
	return panel;
}
