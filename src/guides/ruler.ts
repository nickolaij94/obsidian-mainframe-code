import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { type EditorState, type Range, StateField, type Transaction } from '@codemirror/state';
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


interface RulerState {
	decorations: DecorationSet;
	/** The syntax tree covered the whole document when this was built. */
	complete: boolean;
}

const FENCE_MARKER = /```|~~~/;

function build(state: EditorState): RulerState {
	const complete = syntaxTreeAvailable(state, state.doc.length);
	const settingOn = rulerOn();
	if (!settingOn) {
		// Cheap guard: nothing to do unless some fence line says `ruler`.
		let found = false;
		for (const line of state.doc.iterLines()) {
			if (FENCE_MARKER.test(line) && /ruler/i.test(line)) {
				found = true;
				break;
			}
		}
		if (!found) return { decorations: Decoration.none, complete };
	}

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
	return { decorations: Decoration.set(ranges, true), complete };
}

/** Does this change touch a fence line (old or new text) or delete a line holding a ruler? */
function needsRebuild(tr: Transaction, value: RulerState): boolean {
	let rebuild = false;
	tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
		if (rebuild) return;
		const oldDoc = tr.startState.doc;
		const newDoc = tr.state.doc;
		for (let n = oldDoc.lineAt(fromA).number; n <= oldDoc.lineAt(toA).number; n++) {
			if (FENCE_MARKER.test(oldDoc.line(n).text)) rebuild = true;
		}
		for (let n = newDoc.lineAt(fromB).number; n <= newDoc.lineAt(toB).number; n++) {
			if (FENCE_MARKER.test(newDoc.line(n).text)) rebuild = true;
		}
		// Lines removed at a ruler's position (a block emptied) need a fresh look.
		if (!rebuild && toA > fromA) value.decorations.between(fromA, toA, () => { rebuild = true; });
	});
	return rebuild;
}

/**
 * Rebuild rules, so typing stays cheap: a doc change rebuilds only when it
 * touches a fence line or removes text at a ruler; otherwise the widgets are
 * just mapped through the change. A change of syntax tree alone rebuilds only
 * if the last build ran on a partial tree (long notes parse incrementally).
 */
function update(value: RulerState, tr: Transaction): RulerState {
	if (tr.docChanged) {
		return needsRebuild(tr, value)
			? build(tr.state)
			: { decorations: value.decorations.map(tr.changes), complete: value.complete };
	}
	if (!value.complete && syntaxTree(tr.startState) !== syntaxTree(tr.state)) return build(tr.state);
	return value;
}

/** A fresh field per call, like the guides plugin, so settings changes re-read the setting. */
export const createRulerField = () =>
	StateField.define<RulerState>({
		create: build,
		update,
		provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
	});
