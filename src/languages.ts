import { DEFAULT_SETTINGS, type MainframeCodeSettings, parseAliases } from './settings';

/**
 * Languages this plugin handles:
 *  - cobol       fixed-format COBOL (columns, guides, areas)
 *  - cobol-free  free-format COBOL: COBOL colours, no columns
 *  - jcl         JCL (columns, guides)
 */
export type MainframeLang = 'cobol' | 'cobol-free' | 'jcl';

/** Fixed-format languages: 80-column records, never wrapped, shrink-to-fit. */
export function isFixedFormat(lang: MainframeLang): boolean {
	return lang !== 'cobol-free';
}

let settings: MainframeCodeSettings = DEFAULT_SETTINGS;
let aliases = new Map<string, MainframeLang>();

/** Called by the plugin whenever settings load or change. */
export function configureLanguages(next: MainframeCodeSettings) {
	settings = next;
	aliases = new Map<string, MainframeLang>();
	for (const name of parseAliases(next.cobolAliases)) aliases.set(name, 'cobol');
	for (const name of parseAliases(next.jclAliases)) aliases.set(name, 'jcl');
	// Built-in names always win over user aliases.
	aliases.set('cobol', 'cobol');
	aliases.set('cobol-free', 'cobol-free');
	aliases.set('jcl', 'jcl');
}
configureLanguages(DEFAULT_SETTINGS);

export function langFromName(name: string): MainframeLang | null {
	return aliases.get(name.toLowerCase()) ?? null;
}

/** Language from an opening fence line such as "```cobol" or "~~~ jcl title". */
export function langFromFence(lineText: string): MainframeLang | null {
	const match = /^\s*(?:`{3,}|~{3,})\s*([^\s`{]+)/.exec(lineText);
	return match?.[1] ? langFromName(match[1]) : null;
}

/** Language from a rendered element's `language-xxx` class. */
export function langFromClassList(classList: DOMTokenList): MainframeLang | null {
	for (const cls of Array.from(classList)) {
		if (cls.startsWith('language-')) return langFromName(cls.slice('language-'.length));
	}
	return null;
}

/** Whether new ```cobol preview blocks get a WORKING-STORAGE header on Enter. */
export function headerOn(): boolean {
	return settings.newBlockHeader;
}

/** Whether Tab and Shift+Tab move between column stops in ```cobol and ```jcl blocks. */
export function tabStopsOn(): boolean {
	return settings.tabStops;
}

/** Whether the column ruler setting is on. */
export function rulerOn(): boolean {
	return settings.columnRuler;
}

function guidesOn(lang: MainframeLang): boolean {
	if (lang === 'cobol') return settings.cobolGuides;
	if (lang === 'jcl') return settings.jclGuides;
	return false;
}

/**
 * CSS classes for a block (Reading view `pre`) or line (editor):
 *   mfc-hl      highlighted by this plugin (token colours)
 *   mfc-<lang>  language (guide positions)
 *   mfc-fixed   fixed format: never wrap, shrink to fit
 *   mfc-guides  draw column guides
 */
export function blockClasses(lang: MainframeLang): string[] {
	const classes = ['mfc-hl', `mfc-${lang}`];
	if (isFixedFormat(lang)) classes.push('mfc-fixed');
	if (guidesOn(lang)) classes.push('mfc-guides');
	return classes;
}
