/**
 * COBOL fixed-format areas, shared by Reading view and the editor so both
 * mark the same columns with the same classes.
 *
 *   cols 1-6   sequence area      .mfc-seq
 *   col  7     indicator area     .mfc-ind (+ .mfc-ind-comment / -continuation / -debug)
 *   cols 8-72  Area A + Area B    (no area class)
 *   cols 73+   identification     .mfc-id
 *
 * Offsets below are 0-based string indexes.
 */

export const SEQ_END = 6;
export const IND_END = 7;
export const ID_START = 72;

export type IndicatorKind = 'comment' | 'continuation' | 'debug' | null;

export function indicatorKind(lineText: string): IndicatorKind {
	switch (lineText.charAt(SEQ_END)) {
		case '*':
		case '/':
			return 'comment';
		case '-':
			return 'continuation';
		case 'D':
		case 'd':
			return 'debug';
		default:
			return null;
	}
}

/** Class(es) for the line element. */
export function lineClasses(kind: IndicatorKind): string[] {
	return kind ? [`mfc-line-${kind}`] : [];
}

export interface AreaRange {
	from: number;
	to: number;
	cls: string;
}

/** The area ranges present in a line (empty areas are left out). */
export function areaRanges(lineText: string): AreaRange[] {
	const len = lineText.length;
	const ranges: AreaRange[] = [];
	if (len > 0) ranges.push({ from: 0, to: Math.min(SEQ_END, len), cls: 'mfc-seq' });
	if (len > SEQ_END && lineText.charAt(SEQ_END) !== ' ') {
		const kind = indicatorKind(lineText);
		ranges.push({ from: SEQ_END, to: IND_END, cls: kind ? `mfc-ind mfc-ind-${kind}` : 'mfc-ind' });
	}
	if (len > ID_START) ranges.push({ from: ID_START, to: len, cls: 'mfc-id' });
	return ranges;
}
