/**
 * Shrink-to-fit: work out the largest code font size at which a full
 * fixed-format record (80 columns) fits in the available width.
 *
 * styles.css applies it as `font-size: min(var(--code-size), var(--mfc-fit-size))`,
 * so the theme's size is kept whenever there is room, and text only shrinks
 * when the view is too narrow.
 */

/** Columns to fit, plus a little slack for sub-pixel rounding. */
const FIT_COLUMNS = 80.5;

/** Never shrink below this; narrower views scroll (Reading) or overflow (editor). Set from settings. */
let minFitPx = 9;

export function setMinFitPx(px: number) {
	minFitPx = px;
}

export const FIT_SIZE_VAR = '--mfc-fit-size';

const ratioCache = new Map<string, number>();
let measureCanvas: HTMLCanvasElement | null = null;

/** Width of one character as a fraction of the font size, for a monospace font stack. */
function charWidthRatio(fontFamily: string): number {
	const cached = ratioCache.get(fontFamily);
	if (cached) return cached;
	measureCanvas ??= createEl('canvas');
	const ctx = measureCanvas.getContext('2d');
	if (!ctx) return 0.6;
	ctx.font = `100px ${fontFamily}`;
	const ratio = ctx.measureText('0000000000').width / 10 / 100;
	// Fall back to a typical monospace ratio if measuring failed.
	const safe = ratio > 0.3 && ratio < 1 ? ratio : 0.6;
	ratioCache.set(fontFamily, safe);
	return safe;
}

/** Fonts may finish loading after the first measurement. */
export function clearFitCache() {
	ratioCache.clear();
}

/**
 * Font size (px) at which 80 columns of `codeEl`'s font fit in
 * `availablePx`, or null if there is nothing to measure yet.
 */
export function fitSizePx(availablePx: number, codeEl: HTMLElement): number | null {
	if (availablePx <= 0) return null;
	const ratio = charWidthRatio(getComputedStyle(codeEl).fontFamily);
	const px = availablePx / (FIT_COLUMNS * ratio);
	return Math.max(minFitPx, Math.floor(px * 10) / 10);
}

export function horizontalPadding(el: HTMLElement): number {
	const cs = getComputedStyle(el);
	return (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
}
