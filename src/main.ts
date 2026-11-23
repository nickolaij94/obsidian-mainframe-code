import { Plugin } from 'obsidian';
import { registerPhase0Report } from './dev/phase0-report';
import { editorGuides } from './guides/editor';
import { readingViewGuides } from './guides/reading';

export default class MainframeCodePlugin extends Plugin {
	async onload() {
		this.registerMarkdownPostProcessor(readingViewGuides);
		this.registerEditorExtension(editorGuides);
		registerPhase0Report(this);
	}
}
