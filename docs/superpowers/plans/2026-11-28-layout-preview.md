# Layout Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An optional ISPF-style column ruler above ` ```cobol `/` ```jcl ` blocks, and a ` ```cobol preview ` fence shows a panel under the block with the program's printed report lines at true width, filled with generated samples or values from a following ` ```cobol-sample ` block, live in Reading view, Live Preview and Source mode.

**Architecture:** A pure TypeScript engine in `src/preview/` (no `obsidian` or CodeMirror imports): source extraction → tokenizer → data item parser → picture model → layout → samples → preview model, plus a pure fence/block finder. Two thin view adapters render the model: a Reading view post-processor and a CodeMirror StateField with block widgets. The engine is shaped so a later interpreter (option C) can reuse the parsed items and `format*` functions.

**Tech Stack:** TypeScript 5.8, esbuild, Obsidian API 1.14.4, CodeMirror 6 (`@codemirror/state`, `@codemirror/view`), Vitest for unit tests (new dev dependency).

**Spec:** `docs/superpowers/specs/2026-11-28-layout-preview-design.md`

## Global Constraints

- Mobile-safe: keep `isDesktopOnly: false`. Browser APIs only, no Node or Electron APIs (in `src/`; tests may use Node).
- No network, no telemetry, no remote code.
- DOM: never build HTML from strings. Use Obsidian's helpers (`createDiv`, `createSpan({ text })`, `setCssProps`); global `createEl` for detached elements.
- Clean up on unload: `this.register*` helpers; no leftover listeners.
- Performance: a block's preview must not slow typing. Blocks over **5,000 lines** show a "too large to preview" note instead.
- Engine modules under `src/preview/` must not import `obsidian`, `@codemirror/*`, or `src/settings.ts` / `src/languages.ts` (those import `obsidian`). Pass language lookup in as a function.
- Editing rules follow IBM Enterprise COBOL for z/OS.
- Opt-in only: notes without `preview` on a COBOL fence must render exactly as today.
- UI text in sentence case.
- `npm run build` and `npm run lint` must pass after every task; `npm test` after every task from Task 1 on.
- Don't commit `main.js`.

## Review Focus

1. **Tabs in fixed-format source** (pasted from PC editors): expand each tab to the next multiple of 8 columns before reading columns, and add one warning per block. Test in Task 2.
2. **Short or blank lines, missing sequence numbers** (lines shorter than 7 characters, cols 1–6 blank): no crash, treated as blank. Test in Task 2.
3. **Lowercase or mixed-case COBOL** (`05 cust-name pic x(20) value spaces.`): parsed the same as uppercase; names compared case-insensitively, shown uppercase. Test in Task 3.
4. **Sample values containing `:` or `=`** (`NOTE = "A: B = C"`): quoted values keep them; the record name is only what's before the first `:`. Test in Task 5.
5. **Programs with nothing to preview** (empty block, no DATA DIVISION items, only PROCEDURE DIVISION): panel shows the note "No print lines found", no crash. Test in Task 6.

---

## File map

| File | Responsibility |
|---|---|
| `src/preview/types.ts` | Shared types: `Warning`, `Decimal`, `ValueSpec`, `Usage`, `DataItem`, `Field`, `RecordLayout` |
| `src/preview/picture.ts` | Parse PIC strings; `formatNumber`, `formatAlnum`, `parseDecimal` |
| `src/preview/source.ts` | Block text → logical source lines (fixed/free, comments, continuation, tabs) |
| `src/preview/tokenize.ts` | Source lines → tokens |
| `src/preview/parse.ts` | Tokens → `DataItem` records (sections, clauses, warnings) |
| `src/preview/layout.ts` | `DataItem` → `RecordLayout` (offsets, lengths, OCCURS, REDEFINES, usage sizes) |
| `src/preview/samples.ts` | Generated variants, `cobol-sample` parser, `renderLine` |
| `src/preview/model.ts` | `buildPreview` → `PreviewModel`; record selection |
| `src/ruler.ts` | `makeRuler(width)`, shared by the preview panel and the column ruler |
| `src/guides/ruler.ts` | Column ruler in Reading view and the editor |
| `src/preview/blocks.ts` | `parseFence`, `findPreviewBlocks` over note lines |
| `src/preview/panel.ts` | `renderPanel(model): HTMLElement` (DOM, Obsidian helpers) |
| `src/preview/reading.ts` | Reading view post-processor + `PreviewPanelChild` |
| `src/preview/editor.ts` | CodeMirror StateField + `PreviewWidget` |
| `test/preview/*.test.ts` | Vitest unit tests for the engine and `blocks.ts` |
| Modify `src/main.ts`, `styles.css`, `package.json`, `eslint.config.mts`, `.github/workflows/lint.yml`, `README.md`, `AGENTS.md` | Wiring, styles, tooling, docs |

---

### Task 1: Test runner and picture model

**Files:**
- Create: `src/preview/types.ts`, `src/preview/picture.ts`, `test/preview/picture.test.ts`
- Modify: `package.json` (devDependency `vitest` ^3, script `"test": "vitest run"`), `eslint.config.mts` (add `'test'` to `globalIgnores`), `.github/workflows/lint.yml` (add `- run: npm test` after `npm run build --if-present`)

**Interfaces:**
- Produces in `types.ts`:
  - `interface Warning { message: string; line?: number }` (`line` is 1-based within the block)
  - `interface Decimal { negative: boolean; int: string; frac: string }` (digit strings, no leading-zero normalisation required)
  - `type PictureCategory = 'alphabetic' | 'alphanumeric' | 'alphanumeric-edited' | 'numeric' | 'numeric-edited'`
  - `interface Picture { source: string; category: PictureCategory; length: number; intDigits: number; fracDigits: number; signed: boolean; scale: number; symbols: string[] }` (`symbols`: one entry per character position after expanding `(n)`, `CR`/`DB` as one two-char entry; `length` = display bytes; `scale` = count of trailing `P`s (only trailing `P` is required): `99PPP` → scale 3; `signed` true for `S`, `+`, `-`, `CR`, `DB`)
- Produces in `picture.ts`:
  - `parsePicture(pic: string): Picture | { error: string }`
  - `parseDecimal(text: string): Decimal | null` (accepts `-1234.5`, `+7`, `.5`, `0`; rejects anything else)
  - `formatNumber(pic: Picture, value: Decimal, opts?: { blankWhenZero?: boolean; signSeparate?: 'leading' | 'trailing' }): { text: string; truncated: boolean }`
  - `formatAlnum(pic: Picture, text: string, opts?: { justified?: boolean }): { text: string; truncated: boolean }`

- [ ] **Step 1: Add Vitest, the `test` script, ESLint ignore and the CI step.** Run `npm install -D vitest@^3`.

- [ ] **Step 2: Write the failing tests** in `test/preview/picture.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { formatAlnum, formatNumber, parseDecimal, parsePicture } from '../../src/preview/picture';
import type { Picture } from '../../src/preview/types';

const pic = (s: string) => { const p = parsePicture(s); if ('error' in p) throw new Error(p.error); return p as Picture; };
const num = (p: string, v: string, o?: Parameters<typeof formatNumber>[2]) => formatNumber(pic(p), parseDecimal(v)!, o);

describe('parsePicture', () => {
	it('measures pictures', () => {
		expect(pic('X(20)')).toMatchObject({ category: 'alphanumeric', length: 20 });
		expect(pic('A(3)')).toMatchObject({ category: 'alphabetic', length: 3 });
		expect(pic('S9(7)V99')).toMatchObject({ category: 'numeric', length: 9, intDigits: 7, fracDigits: 2, signed: true });
		expect(pic('$$,$$$,$$9.99-')).toMatchObject({ category: 'numeric-edited', length: 14, intDigits: 7, fracDigits: 2, signed: true });
		expect(pic('ZZ,ZZ9.99')).toMatchObject({ length: 9, intDigits: 5, fracDigits: 2, signed: false });
		expect(pic('99PPP')).toMatchObject({ length: 2, scale: 3 });
		expect(pic('XXBXX')).toMatchObject({ category: 'alphanumeric-edited', length: 5 });
		expect(pic('ZZZ9CR')).toMatchObject({ length: 6, signed: true });
		expect(pic('x(5)')).toMatchObject({ length: 5 });
	});
	it('rejects bad pictures', () => {
		expect('error' in parsePicture('9(')).toBe(true);
		expect('error' in parsePicture('XZ9')).toBe(true);
		expect('error' in parsePicture('')).toBe(true);
	});
});

describe('formatNumber', () => {
	it('edits like Enterprise COBOL', () => {
		expect(num('ZZ,ZZ9.99', '1234.5').text).toBe(' 1,234.50');
		expect(num('ZZ,ZZ9.99', '0').text).toBe('     0.00');
		expect(num('$$,$$$,$$9.99-', '9999999.99').text).toBe('$9,999,999.99 ');
		expect(num('$$,$$$,$$9.99-', '-9999999.99').text).toBe('$9,999,999.99-');
		expect(num('$$,$$$,$$9.99-', '1').text).toBe('        $1.00 ');
		expect(num('-ZZZ9', '-12').text).toBe('-  12');
		expect(num('----9', '-12').text).toBe('  -12');
		expect(num('+++9', '5').text).toBe('  +5');
		expect(num('ZZZ9CR', '-5').text).toBe('   5CR');
		expect(num('ZZZ9CR', '5').text).toBe('   5  ');
		expect(num('ZZZ9DB', '-5').text).toBe('   5DB');
		expect(num('***,**9.99', '12.3').text).toBe('*****12.30');
		expect(num('ZZZZ.ZZ', '0').text).toBe('       ');
		expect(num('ZZZ9.99', '0', { blankWhenZero: true }).text).toBe('       ');
		expect(num('99/99/99', '123199').text).toBe('12/31/99');
		expect(num('999B999', '123456').text).toBe('123 456');
		expect(num('9990', '123').text).toBe('1230');
	});
	it('formats unedited display numerics with IBM zoned signs', () => {
		expect(num('9(5)', '42').text).toBe('00042');
		expect(num('9V99', '1.5').text).toBe('150');
		expect(num('S9(3)', '-123').text).toBe('12L');
		expect(num('S9(3)', '123').text).toBe('12C');
		expect(num('S9(3)', '-120').text).toBe('12}');
		expect(num('S9(3)', '120').text).toBe('12{');
		expect(num('S9(3)', '-5', { signSeparate: 'trailing' }).text).toBe('005-');
		expect(num('S9(3)', '5', { signSeparate: 'leading' }).text).toBe('+005');
		expect(num('99PPP', '12000').text).toBe('12');
	});
	it('reports truncation', () => {
		expect(num('ZZ9', '1234')).toEqual({ text: '234', truncated: true });
		expect(num('9(3)V9', '12.34')).toEqual({ text: '0123', truncated: true });
		expect(num('ZZ9', '-5').truncated).toBe(false); // sign loss is not truncation
	});
});

describe('formatAlnum', () => {
	it('moves alphanumerics', () => {
		expect(formatAlnum(pic('X(5)'), 'AB')).toEqual({ text: 'AB   ', truncated: false });
		expect(formatAlnum(pic('X(5)'), 'ABCDEFG')).toEqual({ text: 'ABCDE', truncated: true });
		expect(formatAlnum(pic('X(5)'), 'AB', { justified: true }).text).toBe('   AB');
		expect(formatAlnum(pic('X(5)'), 'ABCDEFG', { justified: true }).text).toBe('CDEFG');
		expect(formatAlnum(pic('XXBXX'), 'ABCD').text).toBe('AB CD');
	});
});

describe('parseDecimal', () => {
	it('parses plain decimals only', () => {
		expect(parseDecimal('-1234.5')).toEqual({ negative: true, int: '1234', frac: '5' });
		expect(parseDecimal('.5')).toEqual({ negative: false, int: '', frac: '5' });
		expect(parseDecimal('1,234')).toBeNull();
		expect(parseDecimal('abc')).toBeNull();
	});
});
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL, cannot resolve `../../src/preview/picture`.

- [ ] **Step 4: Implement `types.ts` and `picture.ts`.** Approach: align the value on the decimal point into `intDigits`+`fracDigits` digit slots (applying `scale` by dropping that many low-order integer digits), then walk `symbols` left to right. Zero suppression (`Z`, `*`) and floating insertion (`$`, `+`, `-` repeated: the first one in the run is insertion-only, the rest are digit positions) replace leading zeros and the separators (`,`, `B`, `0`, `/`) inside the suppressed area; if every digit position is `Z`/`*` and the value is zero, the whole field is spaces (or `*`s, keeping `.`); fixed `+`/`-`/`CR`/`DB` show the sign or spaces. Zoned sign overpunch on the last digit for `S` without SEPARATE: positive `{ABCDEFGHI}` for 0–9, negative `}JKLMNOPQR`.

- [ ] **Step 5: Run `npm test`, `npm run build`, `npm run lint`.** Expected: all pass.

- [ ] **Step 6: Commit** `feat(preview): picture model with Enterprise COBOL editing` (include `package.json`, `package-lock.json`, `eslint.config.mts`, workflow, `src/preview/*`, `test/preview/*`).

---

### Task 2: Source extraction and tokenizer

**Files:**
- Create: `src/preview/source.ts`, `src/preview/tokenize.ts`, `test/preview/source.test.ts`

**Interfaces:**
- Produces:
  - `interface SourceLine { text: string; line: number }` (in `source.ts`; `line` 1-based within the block)
  - `extractSource(blockText: string, format: 'fixed' | 'free'): { lines: SourceLine[]; warnings: Warning[] }`. Fixed: tabs expanded to the next multiple of 8 (one warning `"Tab characters expanded to 8 columns"` per block), column 7 `*`, `/`, `D`/`d` lines dropped, text = columns 8–72; a `-` in column 7 continues the previous line's open literal (the previous line keeps its text through column 72 including trailing spaces; the continuation contributes the characters after its first quote). Lines shorter than 8 columns produce `''`. Free: whole lines, `*>` to end of line removed (outside literals), tabs left as is.
  - `type TokenKind = 'word' | 'literal' | 'period'`; `interface Token { kind: TokenKind; text: string; line: number; quote?: '"' | "'" }` (in `tokenize.ts`; `literal.text` is the unescaped value)
  - `tokenize(lines: SourceLine[]): Token[]`. Words are runs of non-space, non-quote characters; a word ending in `.` followed by whitespace or end of line yields the word then a `period` token; `,` or `;` followed by a space is a separator and dropped. Doubled quotes inside a literal are one quote.

- [ ] **Step 1: Write the failing tests** in `test/preview/source.test.ts`. Use a helper `fixed(seq: string, ind: string, text: string, id = '')` that builds a line padded so `text` starts at column 8 and `id` at column 73.
  - `extractSource(fixed('000100',' ','01  HEADING-1.', 'RPT00010'), 'fixed').lines` → `[{ text: '01  HEADING-1.'.padEnd(65), line: 1 }]` (columns 8–72 exactly).
  - Lines with `*`, `/`, `D` in column 7 are absent; a 3-character line yields text `''`.
  - Continuation: line 1 `fixed('000200',' ',"    05 FILLER PIC X(70) VALUE 'ABCDEFGHIJ")` and line 2 `fixed('000300','-',"    'KLMNOP'.")` → tokens include a literal whose text is `'ABCDEFGHIJ' + spaces up to column 72 + 'KLMNOP'` (compute the expected padding from the helper's column positions) followed by a period.
  - A line containing a tab → warning message `Tab characters expanded to 8 columns`, and `\tPIC` lands at column 9.
  - Free: `'       05 X PIC X. *> note'` → tokens `05`, `X`, `PIC`, `X`, period; nothing from the comment.
  - `tokenize` on `05 AMT PIC $$,$$9.99-. 05 Y PIC 9(3)V99.` → words `05 AMT PIC $$,$$9.99-` then period, `05 Y PIC 9(3)V99` then period.
  - `VALUE 'IT''S'.` → literal `IT'S`, quote `'`; `VALUE "A, B".` → literal `A, B`; `VALUE -12.5.` → word `-12.5` then period.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL on missing modules.

- [ ] **Step 3: Implement `source.ts` and `tokenize.ts`** with the signatures above.

- [ ] **Step 4: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.

- [ ] **Step 5: Commit** `feat(preview): COBOL source extraction and tokenizer`.

---

### Task 3: Data item parser

**Files:**
- Create: `src/preview/parse.ts`, `test/preview/parse.test.ts`
- Modify: `src/preview/types.ts`

**Interfaces:**
- Consumes: `Token`, `tokenize`, `extractSource`, `parsePicture`, `Picture`, `Warning`.
- Produces in `types.ts`:
  - `type ValueSpec = { kind: 'literal'; text: string } | { kind: 'number'; text: string } | { kind: 'figurative'; name: 'SPACES' | 'ZEROS' | 'HIGH-VALUES' | 'LOW-VALUES' | 'QUOTES' } | { kind: 'all'; text: string }` (singular/plural/`ZEROES`/`ZERO` normalise to the names above)
  - `type Usage = 'display' | 'comp' | 'comp-1' | 'comp-2' | 'comp-3' | 'comp-5' | 'pointer' | 'index'` (`BINARY`, `COMP-4`, `COMPUTATIONAL-4` → `comp`; `PACKED-DECIMAL` → `comp-3`; full `COMPUTATIONAL…` spellings accepted)
  - `interface DataItem { level: number; name: string; picture?: Picture; usage: Usage; value?: ValueSpec; occurs?: number; redefines?: string; blankWhenZero: boolean; justified: boolean; signSeparate?: 'leading' | 'trailing'; children: DataItem[]; line: number; section: 'working-storage' | 'file' | 'local-storage' | 'linkage' | 'none' }` (`name` uppercase; `FILLER` when omitted; `usage` inherited from the group when the item has none)
- Produces in `parse.ts`: `parseDataItems(tokens: Token[]): { records: DataItem[]; warnings: Warning[] }` — `records` are level-01 and level-77 items in source order. Parsing starts after `DATA DIVISION.` and stops at `PROCEDURE DIVISION`; if the block has no `DATA DIVISION` header, the whole block is parsed with section `'none'` (snippets). `FD`/`SD` entries are skipped up to their period. 66 and 88 entries are skipped. Ignored without warning: `SYNC`/`SYNCHRONIZED` (`LEFT`/`RIGHT`), `GLOBAL`, `EXTERNAL`, `IS`, `ARE`, `TIMES`, `CHARACTER`. `COPY name …` → warning `COPY NAME not expanded`, skipped to its period. `EXEC … END-EXEC` skipped. `OCCURS m TO n DEPENDING ON x` → `occurs: n` and warning `NAME: OCCURS DEPENDING ON uses the maximum (n)`. Any other unknown word in an entry → warning `NAME: unsupported clause WORD`, rest of entry skipped. Invalid picture → warning `NAME: invalid PICTURE src (reason)`, item kept without picture.

- [ ] **Step 1: Write the failing tests** in `test/preview/parse.test.ts` (helper `parse(src)` = `parseDataItems(tokenize(extractSource(src,'free').lines))`):
  - The DETAIL-LINE record from the spec (`01 DETAIL-LINE.` / `05 FILLER PIC X VALUE SPACE.` / `05 CUST-NAME PIC X(20).` / `05 FILLER PIC X(2) VALUE SPACES.` / `05 CUST-BAL PIC $$,$$$,$$9.99-.`) → one record named `DETAIL-LINE`, 4 children, names `['FILLER','CUST-NAME','FILLER','CUST-BAL']`, first child value `{kind:'figurative',name:'SPACES'}`.
  - Nesting: `01 R. 05 A. 10 A1 PIC X. 05 B PIC X.` → `R.children` names `['A','B']`, `A.children` names `['A1']`.
  - Lowercase: `01 r. 05 cust-name pic x(20) value spaces.` parses identically (name `CUST-NAME`).
  - Clauses: `PICTURE IS X(3)`, `USAGE IS COMP-3`, `PACKED-DECIMAL`, `VALUE IS 'A'`, `VALUES ARE 'A'`, `VALUE ALL '*'` → `{kind:'all',text:'*'}`, `VALUE -12.5` → `{kind:'number',text:'-12.5'}`, `BLANK WHEN ZERO`, `BLANK ZERO`, `JUST RIGHT`, `SIGN IS TRAILING SEPARATE CHARACTER` → `signSeparate:'trailing'`, `OCCURS 3 TIMES` → `occurs: 3`, `REDEFINES A` → `redefines:'A'`, `05 PIC X(3).` → name `FILLER`.
  - `88 VALID VALUE 'Y'.` and `66 X RENAMES A.` produce no items and no warnings.
  - `COPY RPTLINES.` → warning message `COPY RPTLINES not expanded`.
  - `05 X PIC X(3) FOO.` → warning containing `unsupported clause FOO`.
  - With headers: `DATA DIVISION. FILE SECTION. FD PRTFILE RECORDING MODE F. 01 PRT-REC PIC X(133). WORKING-STORAGE SECTION. 01 H1. 05 FILLER PIC X(5) VALUE 'TITLE'. LINKAGE SECTION. 01 LK PIC X. PROCEDURE DIVISION. MOVE 1 TO X.` → records `PRT-REC` (section `file`), `H1` (`working-storage`), `LK` (`linkage`); nothing from PROCEDURE.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.

- [ ] **Step 3: Implement `parseDataItems`** with a level stack: an item becomes the child of the nearest open item with a lower level.

- [ ] **Step 4: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.

- [ ] **Step 5: Commit** `feat(preview): data division item parser`.

---

### Task 4: Record layout

**Files:**
- Create: `src/preview/layout.ts`, `test/preview/layout.test.ts`
- Modify: `src/preview/types.ts`

**Interfaces:**
- Consumes: `DataItem`, `Picture`.
- Produces in `types.ts`:
  - `interface Field { path: string; name: string; offset: number; length: number; item: DataItem; groupValue: boolean }` (`path` is `NAME` or `NAME(i)` / `NAME(i,j)` for OCCURS, 1-based; `groupValue` true when this is a group item with `VALUE`, emitted as one field covering the group, with its children not emitted)
  - `interface RecordLayout { name: string; length: number; fields: Field[]; item: DataItem }`
- Produces in `layout.ts`:
  - `usageLength(item: DataItem): number` — display: `picture.length` (+1 when `signSeparate`); `comp`/`comp-5`: digits 1–4 → 2, 5–9 → 4, 10–18 → 8; `comp-3`: `ceil((digits + 1) / 2)`; `comp-1`, `pointer`, `index` → 4; `comp-2` → 8. Digits = `intDigits + fracDigits`.
  - `layoutRecord(record: DataItem): RecordLayout` — items with `redefines` are skipped (the original stays); groups contribute the sum of their children × `occurs`.

- [ ] **Step 1: Write the failing tests:**
  - DETAIL-LINE (from Task 3's test source) → `length` 37, fields' `[path, offset, length]`: `['FILLER',0,1]`, `['CUST-NAME',1,20]`, `['FILLER',21,2]`, `['CUST-BAL',23,14]`.
  - `01 R. 05 AMT OCCURS 3 PIC 9(2).` → paths `AMT(1)`,`AMT(2)`,`AMT(3)` at offsets 0, 2, 4; length 6.
  - `01 R. 05 GRP OCCURS 2. 10 A PIC X. 10 B PIC 9.` → paths `A(1)`,`B(1)`,`A(2)`,`B(2)` at 0,1,2,3.
  - `01 R. 05 A PIC X(4). 05 B REDEFINES A PIC 9(4). 05 C PIC X.` → paths `A`,`C`; length 5.
  - `01 R. 05 G VALUE 'ABC'. 10 G1 PIC X. 10 G2 PIC X(2).` → one field `G`, `groupValue: true`, length 3.
  - `usageLength` for `S9(7)V99 COMP-3` → 5, `S9(4) COMP` → 2, `9(9) BINARY` → 4, `S9(18) COMP-5` → 8, `COMP-1` → 4, `POINTER` → 4, `S9(3) SIGN TRAILING SEPARATE` → 4.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `layout.ts`.**
- [ ] **Step 4: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.
- [ ] **Step 5: Commit** `feat(preview): record layout with offsets and usage sizes`.

---

### Task 5: Samples and line rendering

**Files:**
- Create: `src/preview/samples.ts`, `test/preview/samples.test.ts`

**Interfaces:**
- Consumes: `RecordLayout`, `Field`, `formatNumber`, `formatAlnum`, `parseDecimal`, `Warning`.
- Produces:
  - `fieldVariants(field: Field): string[]` — rendered texts of the generated variants (Spec "Generated samples"): `VALUE` → one variant (figurative constants filled to length; `HIGH-VALUES`/`LOW-VALUES` as `·`); alphanumeric/alphanumeric-edited → `X` fill (through `formatAlnum` so edited insertion shows), alphabetic → `A` fill; unedited numeric → all `9`s via `formatNumber`; numeric-edited → `[largest, small (1 in the units position), negative largest if pic.signed]`; non-display usage → `#` × length.
  - `generatedRowCount(layout: RecordLayout): number` — max of `fieldVariants(f).length` over fields (at least 1).
  - `renderLine(layout: RecordLayout, variant: number, values?: ReadonlyMap<string, string>): { text: string; warnings: Warning[] }` — each field uses `values.get(path)` when given (moved with `formatNumber`/`formatAlnum`), else `fieldVariants(f)[min(variant, len − 1)]`. Text length always equals `layout.length`. Warnings (exact message prefixes): `RECORD: FIELD value V is too long for PIC P` (alphanumeric truncation), `RECORD: FIELD value V loses digits (PIC P)` (numeric truncation), `RECORD: FIELD value V is not a number`, `RECORD: no field FIELD`, `RECORD: FIELD is inside group VALUE G, value ignored`, `RECORD: FIELD is USAGE U, shown as #` (once per field when non-display is rendered).
  - `interface SampleRow { record: string; values: Map<string, string>; line: number }`
  - `parseSampleBlock(text: string): { rows: SampleRow[]; warnings: Warning[] }` — per non-blank line: record name = text before the first `:` (trimmed, uppercased; must be one word, else warning `Line N: expected RECORD or RECORD: FIELD = value`); after `:`, comma-separated `FIELD = value` pairs; a value in `"…"` may contain `,`, `:`, `=` and keeps inner spaces; unquoted values are trimmed. Keys uppercased.

- [ ] **Step 1: Write the failing tests:**
  - Using the DETAIL-LINE layout: `generatedRowCount` → 3; `renderLine(l,0).text` → `' ' + 'X'.repeat(20) + '  ' + '$9,999,999.99 '`; `renderLine(l,1).text` ends with `'        $1.00 '`; `renderLine(l,2).text` ends with `'$9,999,999.99-'`.
  - `renderLine(l,0,new Map([['CUST-NAME','ACME SUPPLY CO'],['CUST-BAL','-1234.5']])).text` → `' ' + 'ACME SUPPLY CO'.padEnd(20) + '  ' + '    $1,234.50-'`.
  - Value `'12345678.9'` for `CUST-BAL` → one warning starting `DETAIL-LINE: CUST-BAL value 12345678.9 loses digits`.
  - Unknown field → warning `DETAIL-LINE: no field NOPE`; `'abc'` for `CUST-BAL` → `is not a number`.
  - A heading `01 H1. 05 FILLER PIC X(5) VALUE 'TITLE'. 05 FILLER PIC X(3) VALUE SPACES.` → row count 1, text `'TITLE   '`.
  - A field `PIC S9(5) COMP-3` in a record → text `'###'` (3 bytes) and the USAGE warning.
  - `parseSampleBlock` on `'HEADING-1\nDETAIL-LINE: CUST-NAME = ACME SUPPLY CO, CUST-BAL = -1234.5\n\nDETAIL-LINE: CUST-NAME = "SMITH, JONES", NOTE = "A: B = C"'` → 3 rows; row 0 empty values; row 2 values `CUST-NAME` → `SMITH, JONES`, `NOTE` → `A: B = C`; `line` numbers 1, 2, 4.
  - `'DETAIL LINE: X = 1'` and `'R: X'` → one warning each, no row.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `samples.ts`.**
- [ ] **Step 4: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.
- [ ] **Step 5: Commit** `feat(preview): generated samples, sample block parser, line rendering`.

---

### Task 6: Preview model and block finder

**Files:**
- Create: `src/preview/model.ts`, `src/preview/blocks.ts`, `src/ruler.ts`, `test/preview/model.test.ts`, `test/preview/blocks.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces in `model.ts`:
  - `interface PreviewSection { record: string; length: number; ruler: string; lines: string[] }`
  - `interface PreviewModel { sections: PreviewSection[]; warnings: string[]; notes: string[] }` (warnings formatted as `Line N: message` when the warning has a line)
  - `interface PreviewInput { code: string; format: 'fixed' | 'free'; names?: string[]; sample?: string; extraSample?: boolean }`
  - In `src/ruler.ts`: `makeRuler(width: number): string` — ISPF style: position `i` (1-based) is the digit `(i/10)%10` when `i%10===0`, `+` when `i%5===0`, else `-`.
  - `buildPreview(input: PreviewInput): PreviewModel` — over 5,000 code lines → no sections, note `Too large to preview (over 5,000 lines)`. Records considered: sections `working-storage`, `file`, `none`. Without sample: records named in `names` (any section, any usage), else records that look like print lines (at least one numeric-edited picture or one `FILLER` with `VALUE`, and every field display); one section per record with `generatedRowCount` lines; note `1 record skipped: not a print line` / `N records skipped: not print lines` when N > 0. With sample: one line per sample row in sample order, grouped into consecutive sections when the same record repeats, unknown record → warning `Line N: no record NAME`; when `names` is also given, note `preview= list ignored: the sample block decides which records show`; `extraSample` → warning `Only the first cobol-sample block is used`. No sections and no other note → note `No print lines found`.
- Produces in `blocks.ts`:
  - `interface FenceInfo { lang: string; preview: boolean; names?: string[]; words: string[]; marker: string }` (`words` = all lowercased words after the language, for other flags such as `ruler`; `marker` = the backtick or tilde run)
  - `parseFence(line: string): FenceInfo | null` — only lines starting at column 1 with ```` ``` ```` or `~~~` (3+); words after the language: exact `preview`, or `preview=A,B` (uppercased names).
  - `interface PreviewBlock { fenceLine: number; closeLine: number; lang: 'cobol' | 'cobol-free'; names?: string[]; code: string; sample?: { fenceLine: number; closeLine: number; text: string }; extraSample: boolean }` (0-based line numbers)
  - `findPreviewBlocks(lines: string[], langOf: (name: string) => string | null): PreviewBlock[]` — `langOf` maps a fence language (alias-aware, supplied by the caller from `src/languages.ts`) to `'cobol'`, `'cobol-free'`, `'jcl'` or null. Closing fence: same character, at least as long, nothing else on the line. Unclosed blocks ignored. A `cobol-sample` block pairs with the preview block when it is the next fenced block after it; a second consecutive `cobol-sample` sets `extraSample`.

- [ ] **Step 1: Write the failing tests.**
  `model.test.ts`:
  - `makeRuler(12)` → `'----+----1--'`; `makeRuler(20)` → `'----+----1----+----2'`.
  - Free-format program with `WORKING-STORAGE SECTION.`, `01 WS-COUNT PIC S9(4) COMP.` and the DETAIL-LINE record → one section `{ record: 'DETAIL-LINE', length: 37 }` with 3 lines and `ruler` length 37; notes include `1 record skipped: not a print line`.
  - Same with `names: ['WS-COUNT']` → one section `WS-COUNT`, line `'##'`, a USAGE warning.
  - Same with `sample: 'DETAIL-LINE: CUST-NAME = ACME\nDETAIL-LINE\nNOPE'` → one section `DETAIL-LINE` with 2 lines; warning `Line 3: no record NOPE`.
  - `names` plus `sample` → the `preview= list ignored` note.
  - `code: ''` and `code: 'PROCEDURE DIVISION.\n    DISPLAY "HI".'` → notes `['No print lines found']`, no sections.
  - 5,001 lines → the too-large note.
  `blocks.test.ts` (with `langOf = n => ({ cobol: 'cobol', cbl: 'cobol', 'cobol-free': 'cobol-free', jcl: 'jcl' } as Record<string,string>)[n.toLowerCase()] ?? null`):
  - `parseFence('```cobol preview')` → `{ lang: 'cobol', preview: true }`; `'```cbl preview=h1,detail-line'` → names `['H1','DETAIL-LINE']`; `'```cobol previews'` → preview false; `'> ```cobol preview'` and `'  ```cobol preview'` → null.
  - Note `['# T','```cobol preview','01 R PIC X.','```','text','```cobol-sample','R','```']` → one block, `fenceLine` 1, `closeLine` 3, `code` `'01 R PIC X.'`, `sample.text` `'R'`.
  - A ```` ```jcl ```` block between them → no `sample`. Two consecutive sample blocks → `extraSample: true`. `~~~cobol preview` closed by `~~~` works; ```` ````cobol preview ```` is not closed by ```` ``` ````. Unclosed → `[]`. ```` ```cobol ```` without `preview` → `[]`.

- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `model.ts` and `blocks.ts`.**
- [ ] **Step 4: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.
- [ ] **Step 5: Commit** `feat(preview): preview model and fence/block finder`.

---

### Task 7: Panel DOM, styles and Reading view

**Files:**
- Create: `src/preview/panel.ts`, `src/preview/reading.ts`
- Modify: `src/guides/reading.ts` (call into the preview hook), `src/main.ts`, `styles.css`

**Interfaces:**
- Consumes: `buildPreview`, `findPreviewBlocks`, `PreviewModel`, `langFromName` from `src/languages.ts`.
- Produces:
  - `renderPanel(model: PreviewModel): HTMLElement` (`panel.ts`) — detached `div.mfc-preview` containing per section `div.mfc-pv-label` (`RECORD · N bytes`), `div.mfc-pv-ruler`, one `div.mfc-pv-line` per line where trailing spaces go in a `span.mfc-pv-pad`; then `div.mfc-pv-warn` per warning (prefixed `⚠ `) and `div.mfc-pv-note` per note. Text only via `createSpan({ text })` / `createDiv({ text })`.
  - `createReadingPreview(plugin: Plugin): (el: HTMLElement, ctx: MarkdownPostProcessorContext, pre: HTMLElement, code: HTMLElement) => void` (`reading.ts`) — called from `readingViewGuides` for COBOL blocks; uses `ctx.getSectionInfo(el)`; does nothing when it is null or the section's first line isn't a preview fence found by `findPreviewBlocks`. Inserts the panel after `pre` and adds a `PreviewPanelChild` (a `MarkdownRenderChild` on the panel) that registers `plugin.app.metadataCache.on('changed', (file, data) => …)` for `file.path === ctx.sourcePath`, re-runs `findPreviewBlocks(data.split('\n'), …)`, picks the block whose `code` equals its own, and replaces the panel's children when the new model differs (compare `JSON.stringify` of the model).
  - `readingViewGuides` becomes a factory `createReadingViewGuides(preview: ReturnType<typeof createReadingPreview>): MarkdownPostProcessor` so `main.ts` can pass the plugin in.

Styles (`styles.css`): `.mfc-preview` uses `font-family: var(--font-monospace)`, `font-size: var(--code-size)`, `background: var(--code-background)`, `border-top: 1px solid var(--background-modifier-border)`, `overflow-x: auto`, padding like the code block; lines `white-space: pre`; `.mfc-pv-ruler` and `.mfc-pv-label` in `var(--code-comment)`; `.mfc-pv-pad` with a faint background (`var(--background-modifier-hover)`); `.mfc-pv-warn` in `var(--text-warning)`; `.mfc-pv-note` in `var(--text-muted)`. No shrink-to-fit on the panel.

- [ ] **Step 1: Implement `panel.ts`, `reading.ts`, the `readingViewGuides` factory change, wiring in `main.ts`, and styles.**
- [ ] **Step 2: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.
- [ ] **Step 3: Add the sample note** `E:\projects\plugin-dev-vault\Samples\COBOL report preview.md` (dev vault, not the repo) with: a fixed-format report program in ` ```cobol preview ` (FD print file of 133 bytes, `HEADING-1`, `DETAIL-LINE`, `TOTAL-LINE`, a `WS-COUNTERS` group with COMP fields, a continued literal), a following ` ```cobol-sample ` block, a second program with ` ```cobol-free preview=DETAIL-LINE `, a ` ```cobol ` block without `preview`, and a preview block inside a callout.
- [ ] **Step 4: Verify in Obsidian Reading view** (the user, or `scripts/screenshots.mjs` with Obsidian started with `--remote-debugging-port=9222`): panels under both preview blocks; none under the plain block or the callout; the 133-byte lines scroll sideways inside the panel; the ruler lines up with the text; editing only the sample block in a split editor pane updates the Reading view panel after save; default theme and AnuPpuccin; narrow window.
- [ ] **Step 5: Commit** `feat(preview): Reading view panel`.

---

### Task 8: Live Preview and Source mode

**Files:**
- Create: `src/preview/editor.ts`
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: `findPreviewBlocks`, `buildPreview`, `renderPanel`, `langFromName`.
- Produces: `createPreviewField(): StateField<DecorationSet>` — `create(state)` and `update(value, tr)` (only when `tr.docChanged`) scan `state.doc` lines with `findPreviewBlocks`, and for each block add `Decoration.widget({ widget: new PreviewWidget(key, model), block: true, side: 1 })` at the end of the block's closing fence line; `provide: f => EditorView.decorations.from(f)`. Models are cached in a module-level `Map<string, PreviewModel>` keyed by `lang + '\0' + names + '\0' + code + '\0' + (sample?.text ?? '')` and pruned to the keys used by the latest build. `PreviewWidget.eq(other)` compares `key`; `toDOM()` returns `renderPanel(model)`; `ignoreEvent()` returns `true`.
- `main.ts`: `this.editorExtensions.push(createEditorGuides(), createPreviewField())` in `onload` and in `refreshViews` (so alias changes reach the field).

- [ ] **Step 1: Implement `editor.ts` and the wiring.**
- [ ] **Step 2: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.
- [ ] **Step 3: Verify with the Task 7 sample note** in Live Preview (cursor inside and outside the block) and Source mode: one panel per preview block, at the same place as Reading view; typing in the COBOL block and in the sample block updates the panel with no visible typing lag; the callout block has no panel (and no doubled panel); removing `preview` from the fence removes the panel; changing COBOL aliases in settings keeps working.
- [ ] **Step 4: Commit** `feat(preview): Live Preview and Source mode panel`.

---

### Task 9: Column ruler

**Files:**
- Create: `src/guides/ruler.ts`
- Modify: `src/settings.ts` (`columnRuler: boolean`, default `false`, in `MainframeCodeSettings`, `DEFAULT_SETTINGS`, `sanitizeSettings` via `bool`, and a toggle in the **Column guides** group: name `Column ruler`, desc ``An ISPF-style ruler (----+----1) above ```cobol and ```jcl blocks. Add `ruler` to a block's fence to show it on just that block.``, aliases `['columns', 'ruler', 'cols']`), `src/guides/reading.ts`, `src/guides/editor.ts` or `src/main.ts` (wiring), `styles.css`
- Test: `test/preview/blocks.test.ts` (fence words)

**Interfaces:**
- Consumes: `makeRuler` (`src/ruler.ts`), `parseFence` (`words`), `isFixedFormat` from `src/languages.ts`.
- Produces: `rulerWanted(lang: MainframeLang, fenceLine: string | null, settingOn: boolean): boolean` — true for fixed-format languages when the setting is on or `parseFence(fenceLine)?.words` includes `ruler`; and the two view hooks below.

Behaviour (spec "Column ruler"): Reading view inserts `div.mfc-ruler` (text `makeRuler(80)`) as the first child of the `pre`, before `code`, reading the fence line from `ctx.getSectionInfo(el)` (setting-on rulers need no fence line, so they also appear in callouts). The editor adds `Decoration.widget({ block: true, side: -1 })` at the start of the first code line of each wanted block (from a StateField, like Task 8, or added to Task 8's field). The ruler uses the code font and `var(--mfc-fit-size)` when set, `var(--code-comment)` colour, `user-select: none`, and horizontal padding equal to the code line's so column 1 sits over column 1.

- [ ] **Step 1: Write the failing test** in `test/preview/blocks.test.ts`: `parseFence('```jcl ruler')?.words` → `['ruler']`; `parseFence('```cobol preview ruler')` → `preview: true`, `words` includes `ruler`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL only if Task 6 didn't already return `words`; otherwise PASS, move on.
- [ ] **Step 3: Implement the setting, `rulerWanted`, both view hooks and styles.**
- [ ] **Step 4: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.
- [ ] **Step 5: Verify in Obsidian** in all three views with `Samples/Guide check.md` (its typed ruler lines must sit exactly under the generated one), the setting off then on, ` ```jcl ruler ` with the setting off, a callout with the setting on, `cobol-free` (never a ruler), and a narrow window with shrink to fit (marks still on the guides). Copying a block must not include the ruler.
- [ ] **Step 6: Commit** `feat: optional ISPF-style column ruler`.

---

### Task 10: Documentation

**Files:**
- Modify: `README.md` (a "Column ruler" line in the guides section, the new setting, and a new "Layout preview" section: turning it on, `preview=`, `cobol-sample` syntax with the spec's example, what's supported and the v1 limits: no COPY, no callouts/blockquotes/lists, Enterprise COBOL rules, not a compiler), `AGENTS.md` (Architecture: `src/preview/` engine and adapters; Build and tooling: `npm test`; Files list), `docs/PLAN.md` §8 (mark the column ruler header and the printed-line preview done, keep record layout table, copybooks and option C as future).

- [ ] **Step 1: Update the three docs.**
- [ ] **Step 2: Run `npm test`, `npm run build`, `npm run lint`.** Expected: pass.
- [ ] **Step 3: Add a README screenshot** of the sample note in Reading view via `scripts/screenshots.mjs` (extend it with the new note) to `docs/screenshots/cobol-preview.png`.
- [ ] **Step 4: Commit** `docs: layout preview`.
