import type { AreaRange } from './cobol/areas';
import { indicatorKind, lineClasses } from './cobol/areas';
import { cobolSegments } from './cobol/segments';
import { JclHighlighter } from './jcl/highlighter';
import type { MainframeLang } from './languages';

/** Classes for one line: sorted, non-overlapping segments plus classes for the line element. */
export interface LineResult {
	segments: AreaRange[];
	lineClasses: string[];
}

/**
 * Highlights the lines of one code block, in order, from the first line
 * after the opening fence. Both views use this, so they always agree.
 *
 * `stateful` highlighters (JCL) depend on earlier lines; the editor replays
 * them from the start of the block when it starts drawing mid-block.
 */
export interface LineHighlighter {
	readonly stateful: boolean;
	line(text: string): LineResult;
}

const cobolHighlighter: LineHighlighter = {
	stateful: false,
	line: (text) => ({ segments: cobolSegments(text), lineClasses: lineClasses(indicatorKind(text)) }),
};

export function createHighlighter(lang: MainframeLang): LineHighlighter {
	return lang === 'cobol' ? cobolHighlighter : new JclHighlighter();
}
