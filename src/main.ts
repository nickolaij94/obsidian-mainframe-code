import type { Extension } from '@codemirror/state';
import { debounce, MarkdownView, Plugin } from 'obsidian';
import { createEditorGuides } from './guides/editor';
import { clearFitCache, setMinFitPx } from './guides/fit';
import { createRulerField } from './guides/ruler';
import { createTabKeymap } from './guides/tab-key';
import { createReadingViewGuides } from './guides/reading';
import { configureLanguages } from './languages';
import { pastePlainInBlocks } from './paste';
import { createPreviewField } from './preview/editor';
import { createHeaderKeymap } from './preview/header-key';
import { createReadingPreview } from './preview/reading';
import { DEFAULT_SETTINGS, MainframeCodeSettingTab, type MainframeCodeSettings, sanitizeSettings } from './settings';

export default class MainframeCodePlugin extends Plugin {
	settings: MainframeCodeSettings = { ...DEFAULT_SETTINGS };

	/** Registered once; its contents are swapped when settings change. */
	private readonly editorExtensions: Extension[] = [];

	async onload() {
		await this.loadSettings();
		this.trackWindows();
		this.applyGlobalSettings();

		this.registerMarkdownPostProcessor(createReadingViewGuides(createReadingPreview(this)));
		this.editorExtensions.push(createEditorGuides(), createPreviewField(), createRulerField(), createHeaderKeymap(), createTabKeymap());
		this.registerEditorExtension(this.editorExtensions);
		// A theme or font change can change the code font's character width.
		this.registerEvent(this.app.workspace.on('css-change', clearFitCache));
		// Rich-text pastes would add blank lines and non-breaking spaces to COBOL/JCL.
		this.registerEvent(this.app.workspace.on('editor-paste', pastePlainInBlocks));

		this.addSettingTab(new MainframeCodeSettingTab(this.app, this));
	}

	onunload() {
		for (const doc of this.documents) clearBodySettings(doc.body);
		this.documents.clear();
	}

	async loadSettings() {
		// data.json is untrusted (hand edits, sync): validate every field.
		this.settings = sanitizeSettings(await this.loadData());
	}

	/** Apply changed settings everywhere: CSS variables now, open notes shortly after. */
	applySettings() {
		this.applyGlobalSettings();
		this.refreshViews();
	}

	/** Settings as applied: always validated, whatever wrote them. */
	private get safeSettings(): MainframeCodeSettings {
		return sanitizeSettings(this.settings);
	}

	private applyGlobalSettings() {
		const s = this.safeSettings;
		configureLanguages(s);
		setMinFitPx(s.minFontSize);
		for (const doc of this.documents) this.applyBodySettings(doc.body);
	}

	/**
	 * Every Obsidian window has its own <body>: the main window, popout note
	 * windows, and (since 1.15) the Settings window. Guide colour, strength
	 * and shrink-to-fit are body-level CSS, so apply them to all of them.
	 */
	private readonly documents = new Set<Document>([window.document]);

	private trackWindows() {
		// Popout note windows that were already open when the plugin loaded.
		this.app.workspace.onLayoutReady(() => {
			this.app.workspace.iterateAllLeaves((leaf) => {
				const doc = leaf.view.containerEl.doc;
				if (!this.documents.has(doc)) {
					this.documents.add(doc);
					this.applyBodySettings(doc.body);
				}
			});
		});
		this.registerEvent(
			this.app.workspace.on('window-open', (_win, popout) => {
				this.documents.add(popout.document);
				this.applyBodySettings(popout.document.body);
			}),
		);
		this.registerEvent(
			this.app.workspace.on('window-close', (_win, popout) => {
				this.documents.delete(popout.document);
			}),
		);
	}

	private applyBodySettings(body: HTMLElement) {
		const s = this.safeSettings;
		body.toggleClass('mfc-no-fit', !s.shrinkToFit);
		body.setCssProps({ '--mfc-guide-opacity': `${s.guideOpacity}%` });
		if (s.useCustomGuideColor) body.setCssProps({ '--mfc-guide-base': s.guideColor });
		else body.style.removeProperty('--mfc-guide-base');
	}

	/** Re-decorate editors and re-render Reading views (debounced: text settings change per keystroke). */
	private readonly refreshViews = debounce(
		() => {
			// A new ViewPlugin instance re-reads the settings in every editor.
			this.editorExtensions.length = 0;
			this.editorExtensions.push(createEditorGuides(), createPreviewField(), createRulerField(), createHeaderKeymap(), createTabKeymap());
			this.app.workspace.updateOptions();

			this.app.workspace.getLeavesOfType('markdown').forEach((leaf) => {
				if (leaf.view instanceof MarkdownView) leaf.view.previewMode.rerender(true);
			});
		},
		300,
		true,
	);
}

function clearBodySettings(body: HTMLElement) {
	body.removeClass('mfc-no-fit');
	body.style.removeProperty('--mfc-guide-opacity');
	body.style.removeProperty('--mfc-guide-base');
}
