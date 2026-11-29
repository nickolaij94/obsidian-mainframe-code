import { syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type { Tree } from '@lezer/common';
import { createHighlighter, type LineHighlighter } from '../highlight';
import { blockClasses, langFromFence, type MainframeLang } from '../languages';
import { FIT_SIZE_VAR, fitSizePx, horizontalPadding } from './fit';

/**
 * Live Preview / Source mode: add a line class to every code line inside a
 * COBOL/JCL fenced block so styles.css can draw the column guides, plus
 * token and column-area marks from the same line highlighter Reading view
 * uses (src/highlight.ts). The marks override the colours of Obsidian's
 * built-in COBOL mode, so the editor matches Reading view exactly.
 *
 * Obsidian's HyperMD syntax tree marks code block lines with nodes whose
 * names contain `HyperMD-codeblock-begin`, `HyperMD-codeblock-end` and
 * `HyperMD-codeblock` (see docs/phase0-notes.md). The language is only in
 * the opening fence text.
 */

type LineKind = 'begin' | 'end' | 'code' | 'empty' | 'none';

/** Decorations are immutable, so build each distinct one once. */
const lineDecoCache = new Map<string, Decoration>();
const markDecoCache = new Map<string, Decoration>();

function lineDeco(cls: string): Decoration {
	let deco = lineDecoCache.get(cls);
	if (!deco) lineDecoCache.set(cls, (deco = Decoration.line({ class: cls })));
	return deco;
}

function markDeco(cls: string): Decoration {
	let deco = markDecoCache.get(cls);
	if (!deco) markDecoCache.set(cls, (deco = Decoration.mark({ class: cls })));
	return deco;
}

/** Line class plus token and column-area marks for one code line. */
function decorateLine(
	ranges: Range<Decoration>[],
	lang: MainframeLang,
	highlighter: LineHighlighter,
	lineFrom: number,
	text: string,
) {
	const { segments, lineClasses } = highlighter.line(text);
	ranges.push(lineDeco([...blockClasses(lang), ...lineClasses].join(' ')).range(lineFrom));
	for (const seg of segments) {
		ranges.push(markDeco(seg.cls).range(lineFrom + seg.from, lineFrom + seg.to));
	}
}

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

interface BlockContext {
	/** undefined = inside a block of another language; null = outside any block. */
	lang: MainframeLang | null | undefined;
	/** Line number of the opening fence, when inside a block. */
	beginLine: number;
}

/** The block that contains the line just before `lineNo`, if any. */
function contextBefore(state: EditorState, tree: Tree, lineNo: number): BlockContext {
	for (let n = lineNo - 1; n >= 1; n--) {
		const kind = classify(state, tree, n);
		if (kind === 'begin') return { lang: langFromFence(state.doc.line(n).text) ?? undefined, beginLine: n };
		if (kind === 'end' || kind === 'none') return { lang: null, beginLine: 0 };
		// 'code' or 'empty': keep walking up to find the opening fence.
	}
	return { lang: null, beginLine: 0 };
}

function buildDecorations(view: EditorView): DecorationSet {
	const ranges: Range<Decoration>[] = [];
	const { state } = view;
	const tree = syntaxTree(state);
	let lastLine = 0;

	for (const { from, to } of view.visibleRanges) {
		const first = Math.max(state.doc.lineAt(from).number, lastLine + 1);
		const last = state.doc.lineAt(to).number;
		if (first > last) continue;

		const context = contextBefore(state, tree, first);
		let lang = context.lang;
		let highlighter: LineHighlighter | null = null;
		if (lang) {
			highlighter = createHighlighter(lang);
			// Drawing starts mid-block: replay earlier lines so stateful highlighters (JCL) are in sync.
			if (highlighter.stateful) {
				for (let n = context.beginLine + 1; n < first; n++) highlighter.line(state.doc.line(n).text);
			}
		}

		for (let n = first; n <= last; n++) {
			const kind = classify(state, tree, n);
			const line = state.doc.line(n);
			if (kind === 'begin') {
				lang = langFromFence(line.text) ?? undefined;
				highlighter = lang ? createHighlighter(lang) : null;
			} else if (kind === 'end') {
				lang = null;
				highlighter = null;
			} else if (lang && highlighter && (kind === 'code' || kind === 'empty')) {
				decorateLine(ranges, lang, highlighter, line.from, line.text);
			}
		}
		lastLine = last;
	}
	// sort = true: line and mark decorations at the same position need CodeMirror's ordering.
	return Decoration.set(ranges, true);
}

/**
 * A fresh ViewPlugin per call: the plugin swaps in a new one when settings
 * change, so every open editor re-reads guide and alias settings.
 */
export const createEditorGuides = () => ViewPlugin.fromClass(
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
			this.view.scrollDOM.style.removeProperty('--mfc-line-pad');
		}

		/** Measure (read phase) and set the shrink-to-fit font size (write phase). */
		private requestFit() {
			this.view.requestMeasure({
				key: this,
				read: (view) => {
					const line = view.contentDOM.querySelector<HTMLElement>('.cm-line.mfc-fixed');
					if (!line) return null;
					const px = fitSizePx(line.clientWidth - horizontalPadding(line), line);
					// The column ruler widget sits outside the line; it copies the line's left padding.
					return px === null ? null : { px, pad: getComputedStyle(line).paddingLeft };
				},
				write: (fit, view) => {
					if (fit === null) return;
					const value = `${fit.px}px`;
					const key = `${value} ${fit.pad}`;
					if (key === this.lastFit) return;
					this.lastFit = key;
					view.scrollDOM.setCssProps({ [FIT_SIZE_VAR]: value, '--mfc-line-pad': fit.pad });
					// Line heights change with the font size; let CodeMirror re-measure.
					view.requestMeasure();
				},
			});
		}
	},
	{ decorations: (v) => v.decorations },
);
