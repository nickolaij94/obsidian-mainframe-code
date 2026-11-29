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

export type ValueSpec =
	| { kind: 'literal'; text: string }
	| { kind: 'number'; text: string }
	| { kind: 'figurative'; name: 'SPACES' | 'ZEROS' | 'HIGH-VALUES' | 'LOW-VALUES' | 'QUOTES' }
	| { kind: 'all'; text: string };

export type Usage =
	| 'display'
	| 'comp'
	| 'comp-1'
	| 'comp-2'
	| 'comp-3'
	| 'comp-5'
	| 'pointer'
	| 'index';

export interface DataItem {
	level: number;
	/** Uppercase; FILLER when omitted. */
	name: string;
	picture?: Picture;
	/** Inherited from the nearest group with an explicit USAGE. */
	usage: Usage;
	value?: ValueSpec;
	occurs?: number;
	redefines?: string;
	blankWhenZero: boolean;
	justified: boolean;
	signSeparate?: 'leading' | 'trailing';
	children: DataItem[];
	/** 1-based line within the block. */
	line: number;
	section: 'working-storage' | 'file' | 'local-storage' | 'linkage' | 'none';
}

/** One storage field of a record: an elementary item, or a group item with VALUE. */
export interface Field {
	/** NAME, or NAME(i) / NAME(i,j) for OCCURS (1-based, outer index first). */
	path: string;
	name: string;
	/** Byte offset from the start of the record. */
	offset: number;
	length: number;
	item: DataItem;
	/** True for a group item with VALUE, emitted as one field with its children not emitted. */
	groupValue: boolean;
}

export interface RecordLayout {
	name: string;
	length: number;
	fields: Field[];
	item: DataItem;
	warnings: Warning[];
	/** Over the size limit: not laid out (no fields) and never shown. */
	tooLarge?: boolean;
}
