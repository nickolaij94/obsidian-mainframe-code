import { MarkdownView, Notice, Plugin, apiVersion, loadPrism, normalizePath } from 'obsidian';
import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';

const REPORT_FOLDER = 'Phase 0 reports';

interface PrismLike {
	languages: Record<string, unknown>;
}

/**
 * Dev-only command (from the Phase 0 spike): records how the current view
 * renders code blocks and writes the findings to a note in the vault.
 * Remove before the first public release.
 */
export function registerPhase0Report(plugin: Plugin) {
	plugin.addCommand({
		id: 'phase0-report',
		name: 'Dev: write code block report for the current view',
		checkCallback: (checking: boolean) => {
			const view = plugin.app.workspace.getActiveViewOfType(MarkdownView);
			if (!view) return false;
			if (!checking) void writeReport(plugin, view);
			return true;
		},
	});
}

async function writeReport(plugin: Plugin, view: MarkdownView) {
	const vault = plugin.app.vault;
	{
		const mode = view.getMode() === 'preview'
			? 'Reading view'
			: view.getState().source ? 'Source mode' : 'Live Preview';
		const fileName = view.file?.basename ?? 'untitled';

		const sections: string[] = [
			`# ${mode} – ${fileName}`,
			'',
			`Obsidian API ${apiVersion} · generated ${new Date().toISOString()}`,
			'',
			await prismSection(),
		];

		if (mode === 'Reading view') {
			sections.push(domSection('Rendered code blocks', view.previewMode.containerEl));
		} else {
			const cm = (view.editor as unknown as { cm?: EditorView }).cm;
			if (cm) {
				sections.push(syntaxTreeSection(cm));
				sections.push(editorDomSection(cm));
				sections.push(domSection('Rendered widgets inside the editor (callouts, etc.)', cm.contentDOM));
			} else {
				sections.push('Could not reach the CodeMirror 6 EditorView.');
			}
		}

		const path = normalizePath(`${REPORT_FOLDER}/${fileName} – ${mode}.md`);
		if (!vault.getAbstractFileByPath(REPORT_FOLDER)) {
			await vault.createFolder(REPORT_FOLDER);
		}
		const existing = vault.getFileByPath(path);
		const content = sections.join('\n');
		if (existing) await vault.modify(existing, content);
		else await vault.create(path, content);
		new Notice(`Report written: ${path}`);
	}
}

async function prismSection(): Promise<string> {
	try {
		const prism = (await loadPrism()) as PrismLike;
		const langs = Object.keys(prism.languages);
		const check = ['cobol', 'jcl', 'cbl', 'cob'].map(
			(l) => `- \`${l}\`: ${langs.includes(l) ? 'registered' : 'not registered'}`,
		);
		return ['## Prism', '', ...check, '', `${langs.length} Prism language keys in total.`, ''].join('\n');
	} catch (e) {
		return `## Prism\n\nloadPrism() failed: ${String(e)}\n`;
	}
}

/** Every line of the document with the syntax-tree node names that touch it. */
function syntaxTreeSection(cm: EditorView): string {
	const state = cm.state;
	const tree = ensureSyntaxTree(state, state.doc.length, 2000);
	if (!tree) return '## Syntax tree\n\nTree not ready (timed out).\n';
	const rows: string[] = ['## Syntax tree (HyperMD node names per line)', '', '| Line | Nodes | Text |', '|---|---|---|'];
	for (let n = 1; n <= state.doc.lines; n++) {
		const line = state.doc.line(n);
		const names = new Set<string>();
		tree.iterate({
			from: line.from,
			to: line.to,
			enter: (node) => {
				if (node.name !== 'Document') names.add(node.name);
			},
		});
		rows.push(`| ${n} | ${[...names].map((x) => `\`${x}\``).join(' ')} | \`${escapeCell(line.text)}\` |`);
	}
	return rows.join('\n') + '\n';
}

/** The .cm-line elements the editor drew, with their classes and the token span classes inside them. */
function editorDomSection(cm: EditorView): string {
	const rows: string[] = ['## Editor DOM (visible lines)', '', '| Line classes | Token span classes | Text |', '|---|---|---|'];
	cm.contentDOM.querySelectorAll<HTMLElement>(':scope > .cm-line').forEach((el) => {
		rows.push(`| \`${el.className}\` | ${spanClasses(el)} | \`${escapeCell(el.textContent ?? '')}\` |`);
	});
	return rows.join('\n') + '\n';
}

/** Rendered <pre><code> blocks (Reading view, or widgets such as callouts in Live Preview). */
function domSection(title: string, root: HTMLElement): string {
	const out: string[] = [`## ${title}`, ''];
	const blocks = root.querySelectorAll<HTMLElement>('pre > code');
	if (blocks.length === 0) out.push('No `pre > code` elements found.');
	blocks.forEach((code, i) => {
		const pre = code.parentElement;
		const style = getComputedStyle(code);
		out.push(
			`### Block ${i + 1}`,
			'',
			`- \`pre\` classes: \`${pre?.className ?? ''}\``,
			`- \`code\` classes: \`${code.className}\``,
			`- inside callout: ${code.closest('.callout') ? 'yes' : 'no'}`,
			`- font-family: \`${style.fontFamily}\``,
			`- white-space: \`${style.whiteSpace}\`, tab-size: \`${style.tabSize}\``,
			`- padding-left (pre / code): \`${pre ? getComputedStyle(pre).paddingLeft : '?'}\` / \`${style.paddingLeft}\``,
			`- token classes: ${spanClasses(code)}`,
			`- first line: \`${escapeCell((code.textContent ?? '').split('\n')[0] ?? '')}\``,
			'',
		);
	});
	return out.join('\n') + '\n';
}

function spanClasses(el: HTMLElement): string {
	const counts = new Map<string, number>();
	el.querySelectorAll<HTMLElement>('span').forEach((s) => {
		const c = s.className.trim();
		if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
	});
	if (counts.size === 0) return '(none)';
	return [...counts].map(([c, k]) => `\`${c}\`×${k}`).join(', ');
}

function escapeCell(s: string): string {
	return s.replace(/\|/g, '\\|').replace(/`/g, 'ˋ');
}
