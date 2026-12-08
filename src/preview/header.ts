import { closesFence, isOpeningFence, parseFence } from './blocks';

/**
 * New ```cobol preview blocks: pressing Enter at the end of the opening
 * fence writes the section header in Area A, so the user starts at the
 * 01 levels. Free of Obsidian so it can be tested on its own.
 */

/** The header as it sits in a fixed-format line: column 8, Area A. */
export const WS_HEADER = '       WORKING-STORAGE SECTION.';

/** Blank sequence and indicator areas: the cursor lands in column 8. */
const AREA_A = '       ';

/**
 * Text for Enter at the end of line `at` to insert, or null to leave Enter
 * alone. Only a top-level ```cobol preview fence of a new, empty block
 * qualifies: its next line is missing, blank, or the closing fence.
 */
export function headerInsert(lines: string[], at: number, langOf: (name: string) => string | null): string | null {
	const line = lines[at];
	if (line === undefined) return null;
	// Cheap test first: most lines are not fences.
	const info = parseFence(line.replace(/\r$/, ''));
	if (!info || !info.preview || langOf(info.lang) !== 'cobol') return null;
	const next = lines[at + 1];
	if (next !== undefined && next.trim() !== '' && !closesFence(next, info.marker)) return null;
	if (!isOpeningFence(lines, at)) return null;
	return `\n${WS_HEADER}\n${AREA_A}`;
}
