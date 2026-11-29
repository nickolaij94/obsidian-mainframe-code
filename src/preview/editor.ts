import { type EditorState, type Range, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { langFromName } from '../languages';
import { findPreviewBlocks, type PreviewBlock } from './blocks';
import { buildPreview, type PreviewModel } from './model';
import { renderPanel } from './panel';

/**
 * Live Preview / Source mode: a layout panel under every ` ```cobol preview `
 * block, as a block widget after the closing fence. Block decorations must
 * come from a StateField, not a ViewPlugin.
 */

/** Models by block content; pruned to the keys of the latest build. */
const modelCache = new Map<string, PreviewModel>();

class PreviewWidget extends WidgetType {
	constructor(
		private readonly key: string,
		private readonly model: PreviewModel,
	) {
		super();
	}

	eq(other: PreviewWidget) {
		return other.key === this.key;
	}

	toDOM() {
		const panel = renderPanel(this.model);
		panel.contentEditable = 'false';
		return panel;
	}

	ignoreEvent() {
		return true;
	}
}

function keyFor(block: PreviewBlock): string {
	return [
		block.lang,
		block.names?.join(',') ?? '',
		block.code,
		block.sample?.text ?? '',
		block.extraSample ? 'extra' : '',
	].join('\0');
}

function buildWidgets(state: EditorState): DecorationSet {
	const text = state.doc.toString();
	// Cheap guard: most notes have no preview block at all.
	if (!/preview/i.test(text)) {
		modelCache.clear();
		return Decoration.none;
	}
	const used = new Set<string>();
	const ranges: Range<Decoration>[] = [];
	for (const block of findPreviewBlocks(text.split('\n'), langFromName)) {
		const key = keyFor(block);
		try {
			let model = modelCache.get(key);
			if (!model) {
				model = buildPreview({
					code: block.code,
					format: block.lang === 'cobol-free' ? 'free' : 'fixed',
					names: block.names,
					sample: block.sample?.text,
					extraSample: block.extraSample,
				});
				modelCache.set(key, model);
			}
			used.add(key);
			const widget = Decoration.widget({ widget: new PreviewWidget(key, model), block: true, side: 1 });
			ranges.push(widget.range(state.doc.line(block.closeLine + 1).to));
		} catch (error) {
			console.error('Mainframe Code Blocks: layout preview failed', error);
		}
	}
	for (const key of modelCache.keys()) if (!used.has(key)) modelCache.delete(key);
	return Decoration.set(ranges, true);
}

/** A fresh field per call, like the guides plugin, so settings changes re-read the aliases. */
export const createPreviewField = () =>
	StateField.define<DecorationSet>({
		create: (state) => buildWidgets(state),
		update: (value, tr) => (tr.docChanged ? buildWidgets(tr.state) : value),
		provide: (f) => EditorView.decorations.from(f),
	});
