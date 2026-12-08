import { type Extension, Prec } from '@codemirror/state';
import { type EditorView, keymap } from '@codemirror/view';
import { langFromName, tabStopsOn } from '../languages';
import { tabTransaction } from './tabs';

/** Tab or Shift+Tab inside a ```cobol or ```jcl block: move between column stops (see tabs.ts). */
function stepper(dir: 1 | -1) {
	return (view: EditorView): boolean => {
		if (!tabStopsOn()) return false;
		const spec = tabTransaction(view.state, dir, langFromName);
		if (!spec) return false;
		view.dispatch(spec);
		return true;
	};
}

/** Highest precedence: Obsidian's own Tab (indent) would otherwise run first. It still runs when this declines. */
export const createTabKeymap = (): Extension =>
	Prec.highest(
		keymap.of([
			{ key: 'Tab', run: stepper(1) },
			{ key: 'Shift-Tab', run: stepper(-1) },
		]),
	);
