/** Languages this plugin handles. */
export type MainframeLang = 'cobol' | 'jcl';

/** Fence names that map to each language. */
const ALIASES: Record<string, MainframeLang> = {
	cobol: 'cobol',
	cbl: 'cobol',
	cob: 'cobol',
	cpy: 'cobol',
	jcl: 'jcl',
};

export function langFromName(name: string): MainframeLang | null {
	return ALIASES[name.toLowerCase()] ?? null;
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

/** CSS classes put on a block (Reading view `pre`) or line (editor) of this language. */
export function guideClasses(lang: MainframeLang): string[] {
	return ['mfc-guides', `mfc-${lang}`];
}
