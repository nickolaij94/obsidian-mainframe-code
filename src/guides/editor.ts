import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder, type EditorState } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type { Tree } from '@lezer/common';
import { guideClasses, langFromFence, type MainframeLang } from '../languages';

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

		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}

		update(update: ViewUpdate) {
			if (
				update.docChanged ||
				update.viewportChanged ||
				syntaxTree(update.startState) !== syntaxTree(update.state)
			) {
				this.decorations = buildDecorations(update.view);
			}
		}
	},
	{ decorations: (v) => v.decorations },
);
