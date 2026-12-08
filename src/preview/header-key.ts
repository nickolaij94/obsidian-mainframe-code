import { type Extension, Prec } from '@codemirror/state';
import { type EditorView, keymap } from '@codemirror/view';
import { headerOn, langFromName } from '../languages';
import { headerTransaction } from './header';

/** Enter at the end of a new ```cobol preview fence writes the section header (see header.ts). */
function run(view: EditorView): boolean {
	if (!headerOn()) return false;
	const spec = headerTransaction(view.state, langFromName);
	if (!spec) return false;
	view.dispatch(spec);
	return true;
}

/** Highest precedence: Obsidian's own Enter (lists, pairs) would otherwise run first. It still runs when this declines. */
export const createHeaderKeymap = (): Extension => Prec.highest(keymap.of([{ key: 'Enter', run }]));
