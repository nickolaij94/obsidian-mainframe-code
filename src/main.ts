import { Plugin } from 'obsidian';
import { registerPhase0Report } from './dev/phase0-report';
import { editorGuides } from './guides/editor';
import { clearFitCache } from './guides/fit';
import { readingViewGuides } from './guides/reading';

export default class MainframeCodePlugin extends Plugin {
	async onload() {
		this.registerMarkdownPostProcessor(readingViewGuides);
		// A theme or font change can change the code font's character width.
		this.registerEvent(this.app.workspace.on('css-change', clearFitCache));
		this.registerEditorExtension(editorGuides);
		registerPhase0Report(this);
	}
}
