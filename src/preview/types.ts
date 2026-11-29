/** A problem found while building a layout preview. */
export interface Warning {
	message: string;
	/** 1-based line within the block. */
	line?: number;
}

/** A plain decimal value as digit strings (no leading-zero normalisation). */
export interface Decimal {
	negative: boolean;
	int: string;
	frac: string;
}

export type PictureCategory =
	| 'alphabetic'
	| 'alphanumeric'
	| 'alphanumeric-edited'
	| 'numeric'
	| 'numeric-edited';

export interface Picture {
	source: string;
	category: PictureCategory;
	/** Display length in bytes. */
	length: number;
	intDigits: number;
	fracDigits: number;
	signed: boolean;
	/** Count of trailing P symbols. */
	scale: number;
	/** One entry per character position after expanding (n); CR and DB are one two-character entry. */
	symbols: string[];
}
