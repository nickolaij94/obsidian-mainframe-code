import { type App, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import type MainframeCodePlugin from './main';

/** Stored in data.json. Keys are flat so the declarative settings API can bind to them. */
export interface MainframeCodeSettings {
	cobolGuides: boolean;
	jclGuides: boolean;
	guideOpacity: number;
	useCustomGuideColor: boolean;
	guideColor: string;
	shrinkToFit: boolean;
	minFontSize: number;
	cobolAliases: string;
	jclAliases: string;
}

export const DEFAULT_SETTINGS: MainframeCodeSettings = {
	cobolGuides: true,
	jclGuides: true,
	guideOpacity: 55,
	useCustomGuideColor: false,
	guideColor: '#7f849c',
	shrinkToFit: true,
	minFontSize: 9,
	cobolAliases: 'cbl, cob, cpy',
	jclAliases: '',
};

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
