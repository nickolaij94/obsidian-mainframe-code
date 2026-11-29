import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Range, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { isFixedFormat, langFromFence, rulerOn, type MainframeLang } from '../languages';
import { parseFence } from '../preview/blocks';
import { makeRuler } from '../ruler';

/**
 * Optional ISPF-style column ruler above ```cobol and ```jcl blocks, in
 * Reading view (a `div.mfc-ruler` inside the `pre`) and in the editor (a
 * block widget before the first code line). It is not part of the code.
 */

export const RULER_WIDTH = 80;

/**
 * Whether a block gets a ruler: fixed-format languages only, when the
 * setting is on or the fence has the word `ruler` (` ```jcl ruler `).
 * The caller passes the setting so this stays free of settings state.
 */
export function rulerWanted(lang: MainframeLang, fenceLine: string | null, settingOn: boolean): boolean {
	if (!isFixedFormat(lang)) return false;
	if (settingOn) return true;
	return fenceLine !== null && (parseFence(fenceLine)?.words.includes('ruler') ?? false);
}

/** Reading view: put the ruler first in the `pre`, once. */
export function addReadingRuler(pre: HTMLElement) {
	if (pre.firstElementChild?.classList.contains('mfc-ruler')) return;
	pre.prepend(createDiv({ cls: 'mfc-ruler', text: makeRuler(RULER_WIDTH) }));
}

class RulerWidget extends WidgetType {
	eq(other: RulerWidget) {
		return other instanceof RulerWidget;
	}

	toDOM() {
		const el = createDiv({ cls: 'mfc-ruler', text: makeRuler(RULER_WIDTH) });
		el.contentEditable = 'false';
		return el;
	}

	ignoreEvent() {
		return true;
	}
}

const rulerDeco = Decoration.widget({ widget: new RulerWidget(), block: true, side: -1 });

function buildRulers(state: EditorState): DecorationSet {
	const settingOn = rulerOn();
	// Cheap guard: nothing to do when the setting is off and no fence says `ruler`.
	if (!settingOn && !/ruler/i.test(state.doc.toString())) return Decoration.none;

	const fenceLines: number[] = [];
	const endLines = new Set<number>();
	syntaxTree(state).iterate({
		enter: (node) => {
			const name = node.name;
			if (name.includes('HyperMD-codeblock-begin')) {
				const n = state.doc.lineAt(node.from).number;
				if (fenceLines[fenceLines.length - 1] !== n) fenceLines.push(n);
			} else if (name.includes('HyperMD-codeblock-end')) {
				endLines.add(state.doc.lineAt(node.from).number);
			}
		},
	});

	const ranges: Range<Decoration>[] = [];
	for (const n of fenceLines) {
		if (n >= state.doc.lines) continue;
		const fence = state.doc.line(n).text;
		const lang = langFromFence(fence);
		// An empty block (closing fence right after the opening one) gets no ruler.
		if (!lang || endLines.has(n + 1) || !rulerWanted(lang, fence, settingOn)) continue;
		ranges.push(rulerDeco.range(state.doc.line(n + 1).from));
	}
	return Decoration.set(ranges, true);
}

/** A fresh field per call, like the guides plugin, so settings changes re-read the setting. */
export const createRulerField = () =>
	StateField.define<DecorationSet>({
		create: (state) => buildRulers(state),
		update: (value, tr) =>
			tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? buildRulers(tr.state) : value,
		provide: (f) => EditorView.decorations.from(f),
	});
