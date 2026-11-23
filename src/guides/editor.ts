import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder, type EditorState } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type { Tree } from '@lezer/common';
import { guideClasses, langFromFence, type MainframeLang } from '../languages';
import { FIT_SIZE_VAR, fitSizePx, horizontalPadding } from './fit';

/**
 * Live Preview / Source mode: add a line class to every code line inside a
 * COBOL/JCL fenced block so styles.css can draw the column guides.
 *
 * Obsidian's HyperMD syntax tree marks code block lines with nodes whose
 * names contain `HyperMD-codeblock-begin`, `HyperMD-codeblock-end` and
 * `HyperMD-codeblock` (see docs/phase0-notes.md). The language is only in
 * the opening fence text.
 */

type LineKind = 'begin' | 'end' | 'code' | 'empty' | 'none';

const lineDecorations: Record<MainframeLang, Decoration> = {
	cobol: Decoration.line({ class: guideClasses('cobol').join(' ') }),
	jcl: Decoration.line({ class: guideClasses('jcl').join(' ') }),
};

function classify(state: EditorState, tree: Tree, lineNo: number): LineKind {
	const line = state.doc.line(lineNo);
	let kind: LineKind = line.length === 0 ? 'empty' : 'none';
	tree.iterate({
		from: line.from,
		to: line.to,
		enter: (node) => {
			const name = node.name;
			if (name.includes('HyperMD-codeblock-begin')) kind = 'begin';
			else if (name.includes('HyperMD-codeblock-end')) {
				if (kind !== 'begin') kind = 'end';
			} else if (name.includes('HyperMD-codeblock') && (kind === 'none' || kind === 'empty')) {
				kind = 'code';
			}
		},
	});
	return kind;
}

/** Language of the block that contains the line just before `lineNo`, or null if outside one. */
function contextBefore(state: EditorState, tree: Tree, lineNo: number): MainframeLang | null | undefined {
	for (let n = lineNo - 1; n >= 1; n--) {
		const kind = classify(state, tree, n);
		if (kind === 'begin') return langFromFence(state.doc.line(n).text) ?? undefined;
		if (kind === 'end' || kind === 'none') return null;
		// 'code' or 'empty': keep walking up to find the opening fence.
	}
	return null;
}

function buildDecorations(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const { state } = view;
	const tree = syntaxTree(state);
	let lastLine = 0;

	for (const { from, to } of view.visibleRanges) {
		const first = Math.max(state.doc.lineAt(from).number, lastLine + 1);
		const last = state.doc.lineAt(to).number;
		if (first > last) continue;

		// undefined = inside a block of another language; null = outside any block.
		let lang = contextBefore(state, tree, first);
		for (let n = first; n <= last; n++) {
			const kind = classify(state, tree, n);
			const line = state.doc.line(n);
			if (kind === 'begin') lang = langFromFence(line.text) ?? undefined;
			else if (kind === 'end') lang = null;
			else if (lang && (kind === 'code' || kind === 'empty')) {
				builder.add(line.from, line.from, lineDecorations[lang]);
			}
		}
		lastLine = last;
	}
	return builder.finish();
}

export const editorGuides = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		private lastFit = '';

		constructor(private readonly view: EditorView) {
			this.decorations = buildDecorations(view);
			this.requestFit();
		}

		update(update: ViewUpdate) {
			const treeChanged = syntaxTree(update.startState) !== syntaxTree(update.state);
			if (update.docChanged || update.viewportChanged || treeChanged) {
				this.decorations = buildDecorations(update.view);
			}
			if (update.docChanged || update.viewportChanged || update.geometryChanged || treeChanged) {
				this.requestFit();
			}
		}

		destroy() {
			this.view.scrollDOM.style.removeProperty(FIT_SIZE_VAR);
		}

		/** Measure (read phase) and set the shrink-to-fit font size (write phase). */
		private requestFit() {
			this.view.requestMeasure({
				key: this,
				read: (view) => {
					const line = view.contentDOM.querySelector<HTMLElement>('.cm-line.mfc-guides');
					if (!line) return null;
					return fitSizePx(line.clientWidth - horizontalPadding(line), line);
				},
				write: (px, view) => {
					if (px === null) return;
					const value = `${px}px`;
					if (value === this.lastFit) return;
					this.lastFit = value;
					view.scrollDOM.setCssProps({ [FIT_SIZE_VAR]: value });
					// Line heights change with the font size; let CodeMirror re-measure.
					view.requestMeasure();
				},
			});
		}
	},
	{ decorations: (v) => v.decorations },
);
