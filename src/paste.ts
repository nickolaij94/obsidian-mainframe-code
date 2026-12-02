import type { Editor } from 'obsidian';
import { langFromName } from './languages';
import { fenceLangAt, plainSource } from './preview/blocks';

/**
 * Pastes plain text into COBOL and JCL code blocks.
 *
 * Editors, IDEs and terminal emulators also put HTML on the clipboard,
 * often one element per line. Obsidian turns that into Markdown even inside
 * a code block: a blank line after every line and non-breaking spaces for
 * the indentation, which breaks the column layout. Inside our blocks the
 * plain text is what the user means; elsewhere Obsidian pastes as usual.
 */
export function pastePlainInBlocks(evt: ClipboardEvent, editor: Editor): void {
	if (evt.defaultPrevented) return;
	const data = evt.clipboardData;
	// Without HTML Obsidian already pastes the plain text unchanged.
	if (!data || !Array.from(data.types).includes('text/html')) return;
	const text = data.getData('text/plain');
	if (!text) return;
	// With several cursors some may sit outside a block: leave it to Obsidian.
	if (editor.listSelections().length > 1) return;

	const at = editor.getCursor('from').line;
	const lines: string[] = [];
	for (let i = 0; i <= at; i++) lines.push(editor.getLine(i));
	const lang = fenceLangAt(lines, at);
	if (!lang || !langFromName(lang)) return;

	evt.preventDefault();
	editor.replaceSelection(plainSource(text));
}
