import { type App, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import type MainframeCodePlugin from './main';

/** Stored in data.json. Keys are flat so the declarative settings API can bind to them. */
export interface MainframeCodeSettings {
	cobolGuides: boolean;
	jclGuides: boolean;
	columnRuler: boolean;
	guideOpacity: number;
	useCustomGuideColor: boolean;
	guideColor: string;
	shrinkToFit: boolean;
	minFontSize: number;
	cobolAliases: string;
	jclAliases: string;
	newBlockHeader: boolean;
	tabStops: boolean;
}

export const DEFAULT_SETTINGS: MainframeCodeSettings = {
	cobolGuides: true,
	jclGuides: true,
	columnRuler: false,
	guideOpacity: 55,
	useCustomGuideColor: false,
	guideColor: '#7f849c',
	shrinkToFit: true,
	minFontSize: 9,
	cobolAliases: 'cbl, cob, cpy',
	jclAliases: '',
	newBlockHeader: true,
	tabStops: true,
};

/**
 * Validate settings read from data.json (or written by a control). The file
 * can be edited by hand or arrive through sync, so nothing in it is trusted:
 * unknown keys are dropped, wrong types fall back to defaults, numbers are
 * clamped to the slider ranges, and the colour must be a hex colour before
 * it reaches CSS.
 */
export function sanitizeSettings(raw: unknown): MainframeCodeSettings {
	const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const bool = (key: keyof MainframeCodeSettings, fallback: boolean) =>
		typeof data[key] === 'boolean' ? data[key] : fallback;
	const num = (key: keyof MainframeCodeSettings, fallback: number, min: number, max: number) => {
		const v = data[key];
		return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
	};
	const str = (key: keyof MainframeCodeSettings, fallback: string, maxLength: number) => {
		const v = data[key];
		return typeof v === 'string' ? v.slice(0, maxLength) : fallback;
	};
	const d = DEFAULT_SETTINGS;
	const color = str('guideColor', d.guideColor, 9);
	return {
		cobolGuides: bool('cobolGuides', d.cobolGuides),
		jclGuides: bool('jclGuides', d.jclGuides),
		columnRuler: bool('columnRuler', d.columnRuler),
		guideOpacity: num('guideOpacity', d.guideOpacity, 10, 100),
		useCustomGuideColor: bool('useCustomGuideColor', d.useCustomGuideColor),
		guideColor: /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color) ? color : d.guideColor,
		shrinkToFit: bool('shrinkToFit', d.shrinkToFit),
		minFontSize: num('minFontSize', d.minFontSize, 6, 14),
		cobolAliases: str('cobolAliases', d.cobolAliases, 500),
		jclAliases: str('jclAliases', d.jclAliases, 500),
		newBlockHeader: bool('newBlockHeader', d.newBlockHeader),
		tabStops: bool('tabStops', d.tabStops),
	};
}

/** Split a comma/space separated list of fence names. */
export function parseAliases(list: string): string[] {
	return list
		.split(/[\s,]+/)
		.map((s) => s.trim().toLowerCase())
		.filter((s) => /^[a-z0-9_+#.-]+$/.test(s));
}

export class MainframeCodeSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: MainframeCodePlugin,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		// Read settings lazily: the object can be replaced after this runs.
		const s = () => this.plugin.settings;
		return [
			{
				type: 'group',
				heading: 'Column guides',
				items: [
					{
						name: 'COBOL guides',
						desc: 'Lines after columns 6, 7, 11 and 72 in ```cobol blocks.',
						aliases: ['columns', 'ruler'],
						control: { type: 'toggle', key: 'cobolGuides', defaultValue: DEFAULT_SETTINGS.cobolGuides },
					},
					{
						name: 'JCL guides',
						desc: 'Lines after columns 2, 10, 16, 71 and 72 in ```jcl blocks.',
						aliases: ['columns', 'ruler'],
						control: { type: 'toggle', key: 'jclGuides', defaultValue: DEFAULT_SETTINGS.jclGuides },
					},
					{
						name: 'Column ruler',
						desc: 'An ISPF-style ruler (----+----1) above ```cobol and ```jcl blocks. Add `ruler` to a block\'s fence to show it on just that block.',
						aliases: ['columns', 'ruler', 'cols'],
						control: { type: 'toggle', key: 'columnRuler', defaultValue: DEFAULT_SETTINGS.columnRuler },
					},
					{
						name: 'Tab moves to column stops',
						desc: 'In ```cobol and ```jcl blocks, Tab and Shift+Tab move between column stops instead of inserting a tab.',
						aliases: ['tab', 'indent', 'columns'],
						control: { type: 'toggle', key: 'tabStops', defaultValue: DEFAULT_SETTINGS.tabStops },
					},
					{
						name: 'Guide strength',
						desc: 'How visible the guide lines are.',
						aliases: ['opacity'],
						control: {
							type: 'slider',
							key: 'guideOpacity',
							min: 10,
							max: 100,
							step: 5,
							defaultValue: DEFAULT_SETTINGS.guideOpacity,
							displayFormat: (v) => `${v}%`,
						},
					},
					{
						name: 'Custom guide colour',
						desc: "Off: use the theme's faint text colour.",
						aliases: ['color'],
						control: { type: 'toggle', key: 'useCustomGuideColor', defaultValue: DEFAULT_SETTINGS.useCustomGuideColor },
					},
					{
						name: 'Guide colour',
						aliases: ['color'],
						visible: () => s().useCustomGuideColor,
						control: { type: 'color', key: 'guideColor', defaultValue: DEFAULT_SETTINGS.guideColor },
					},
				],
			},
			{
				type: 'group',
				heading: 'Layout',
				items: [
					{
						name: 'Shrink to fit',
						desc: 'In narrow views, make the code font smaller so all 80 columns fit. Lines never wrap either way.',
						aliases: ['font size', 'narrow', 'wrap'],
						control: { type: 'toggle', key: 'shrinkToFit', defaultValue: DEFAULT_SETTINGS.shrinkToFit },
					},
					{
						name: 'Smallest font size',
						desc: 'Shrink to fit never goes below this. Narrower views scroll (Reading view) or overflow (editor).',
						visible: () => s().shrinkToFit,
						control: {
							type: 'slider',
							key: 'minFontSize',
							min: 6,
							max: 14,
							step: 1,
							defaultValue: DEFAULT_SETTINGS.minFontSize,
							displayFormat: (v) => `${v}px`,
						},
					},
				],
			},
			{
				type: 'group',
				heading: 'Preview',
				items: [
					{
						name: 'Add WORKING-STORAGE header to new preview blocks',
						desc: 'Pressing Enter after a new ```cobol preview fence writes WORKING-STORAGE SECTION. in column 8.',
						aliases: ['section', 'template', 'snippet'],
						control: { type: 'toggle', key: 'newBlockHeader', defaultValue: DEFAULT_SETTINGS.newBlockHeader },
					},
				],
			},
			{
				type: 'group',
				heading: 'Fence names',
				items: [
					{
						name: 'More COBOL fence names',
						desc: 'Comma-separated, in addition to cobol. Use ```cobol-free for free-format COBOL (no columns).',
						aliases: ['alias', 'language'],
						control: { type: 'text', key: 'cobolAliases', placeholder: 'cbl, cob, cpy', defaultValue: DEFAULT_SETTINGS.cobolAliases },
					},
					{
						name: 'More JCL fence names',
						desc: 'Comma-separated, in addition to jcl. For example: proc, jes.',
						aliases: ['alias', 'language'],
						control: { type: 'text', key: 'jclAliases', placeholder: 'proc, jes', defaultValue: DEFAULT_SETTINGS.jclAliases },
					},
				],
			},
		];
	}

	async setControlValue(key: string, value: unknown) {
		await super.setControlValue(key, value);
		// Show/hide dependent settings (guide colour, smallest font size).
		this.refreshDomState();
		this.plugin.applySettings();
	}
}
