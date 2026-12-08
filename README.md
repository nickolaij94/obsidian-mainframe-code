# Mainframe Code Blocks

Syntax highlighting and column guides for **COBOL** and **JCL** code blocks in [Obsidian](https://obsidian.md).

Paste a COBOL program or a JCL job into a note and it looks the way it does in ISPF or a modern mainframe editor. It looks the same in Reading view, Live Preview and Source mode.

![COBOL in Reading view: dimmed sequence and identification areas, comment lines, continuation and debug indicators, column guides](docs/screenshots/cobol-reading.png)

![A JCL SORT job: names, operations, parameters, symbols, in-stream data with a custom delimiter, IF/THEN/ELSE](docs/screenshots/jcl-reading.png)

<sub>Screenshots: Obsidian 1.15 with the AnuPpuccin theme (dark).</sub>

## Features

- **Column guides.** Thin vertical lines show the fixed-format columns.
  - COBOL: after columns 6, 7, 11 and 72 (sequence area, indicator, Area A, end of Area B).
  - JCL: after columns 2, 10, 16, 71 and 72 (`//`, name field, continuation limit, continuation column).
- **Column ruler.** An optional ISPF `COLS`-style ruler (`----+----1----+----2…`) above fixed-format blocks. See [Column ruler](#column-ruler).
- **Layout preview.** Printed report lines under a COBOL block, built from its data definitions, without compiling anything. See [Layout preview](#layout-preview).
- **SORT preview.** Run a JCL job's DFSORT step over sample records: see which fields it reads, which records it keeps and what it writes. See [SORT preview](#sort-preview).
- **Clean pasting.** Code copied from an editor, IDE or terminal pastes into a `cobol` or `jcl` block as plain text: no blank line between lines, no non-breaking spaces. Blocks in callouts, blockquotes and lists still use Obsidian's own paste (use *Paste as plain text* there).
- **COBOL highlighting**, the same in every view:
  - keywords, built-ins, figurative constants, numbers, strings;
  - sequence numbers (cols 1–6) and the identification area (cols 73–80) are dimmed;
  - `*` and `/` comment lines; `-` continuation and `D` debugging lines are marked;
  - continued literals end at column 72 instead of spilling into the rest of the program.
- **JCL highlighting:**
  - job, step and DD names; `JOB`, `EXEC`, `DD`, `SET`, `IF`/`THEN`/`ELSE`/`ENDIF`, `JCLLIB`, `INCLUDE`…;
  - `PARAM=` keywords, values, quoted strings, numbers, `&SYMBOLS.` and `&&TEMP` datasets;
  - `//*` comments and comments after the operands;
  - in-stream data after `DD *` and `DD DATA` (with `DLM=`), shown as data, not JCL;
  - operand and string continuation; JES2 statements such as `/*JOBPARM`.
- **Same look while you edit.** Live Preview and Source mode match Reading view exactly:

  ![The same COBOL program in Live Preview](docs/screenshots/cobol-live-preview.png)

- **Columns stay put.** Fixed-format lines never wrap, whatever the theme. In a narrow window the code font shrinks just enough for all 80 columns to fit:

  ![A narrow window: the font shrinks so all 80 columns still fit](docs/screenshots/narrow-shrink-to-fit.png)

- **Free-format COBOL:** use ` ```cobol-free ` for COBOL colours without columns (`*>` comments).
- **Uses your theme's code colours**, so it works in light and dark mode and with themes such as AnuPpuccin.
- **Mobile-friendly:** only browser APIs, no desktop-only features.

## Usage

Use the language name on a fenced code block:

````markdown
```cobol
000100 IDENTIFICATION DIVISION.
000200 PROGRAM-ID. HELLO.
000300 PROCEDURE DIVISION.
000400     DISPLAY 'HELLO, WORLD'.
000500     STOP RUN.
```

```jcl
//HELLO    JOB (ACCT),'HELLO',CLASS=A,MSGCLASS=X
//STEP01   EXEC PGM=IEFBR14
```
````

| Fence                        | Language                       |
| ---------------------------- | ------------------------------ |
| `cobol`, `cbl`, `cob`, `cpy` | Fixed-format COBOL             |
| `cobol-free`                 | Free-format COBOL (no columns) |
| `jcl`                        | JCL                            |

You can add more fence names in the settings.

## Settings

![Mainframe Code Blocks settings](docs/screenshots/settings.png)

| Setting                      | Default             |                                                               |
| ---------------------------- | ------------------- | ------------------------------------------------------------- |
| COBOL guides / JCL guides    | On                  | Show column guides per language.                              |
| Column ruler                 | Off                 | Show a column ruler above every `cobol` and `jcl` block.      |
| Guide strength               | 55%                 | How visible the guide lines are.                              |
| Custom guide colour          | Off                 | Use your own colour instead of the theme's faint text colour. |
| Shrink to fit                | On                  | Shrink the code font in narrow views so 80 columns fit.       |
| Smallest font size           | 9px                 | Shrink to fit never goes below this. Can make even smaller.   |
| More COBOL / JCL fence names | `cbl, cob, cpy` / – | Extra fence names for each language.                          |
| Tab moves to column stops    | On                  | Tab and Shift+Tab move between column stops in `cobol` and `jcl` blocks. |
| Add WORKING-STORAGE header to new preview blocks | On | Enter after a new ` ```cobol preview ` fence writes the section header in column 8. |

## Tab stops

In ` ```cobol ` and ` ```jcl ` blocks, Tab moves the cursor to the next column stop, padding with spaces, and Shift+Tab moves it back (deleting the spaces if nothing else is in the way). Space and Backspace still move one column. COBOL stops are columns 7, 8, 12, then every 4 columns to 72, and 73. JCL stops are columns 3, 11, 17, 72 and 73. Past the last stop Tab does nothing instead of inserting a tab character. Tab works as usual everywhere else: outside these blocks, on fence lines, in `cobol-free` blocks, in blocks inside quotes, callouts or lists (the fence must start in column 1), and when text is selected, where Obsidian's own indenting applies.

## Column ruler

Turn on **Column ruler** in the settings to show a ruler line above every ` ```cobol ` and ` ```jcl ` block, or add the word `ruler` to one block's opening fence:

````markdown
```jcl ruler
//HELLO    JOB (ACCT),'HELLO',CLASS=A,MSGCLASS=X
```
````

The ruler is 80 columns wide and uses the code font, so its marks line up with the guides and the code. It isn't part of the code: copying the block doesn't copy it. It works in all three views. `cobol-free` never gets a ruler, because it has no columns. In callouts it shows in Reading view when the setting is on; the `ruler` fence word only works on unindented fences.

## Layout preview

See what a report program prints without compiling it. Add `preview` to a COBOL block's opening fence and a panel under the block shows the printed lines, built from the program's own data definitions. Each record gets its name and length in bytes, a column ruler and its lines. Blocks without `preview` look exactly as before.

In a new block, pressing Enter after ` ```cobol preview ` writes `WORKING-STORAGE SECTION.` in column 8 and puts the cursor in column 8 of the next line, ready for your `01` levels. Turn this off under **Preview** in the plugin's settings.

````markdown
```cobol preview
       WORKING-STORAGE SECTION.
       01  HEADING-1.
           05  FILLER        PIC X(21) VALUE ' CUSTOMER NAME'.
           05  FILLER        PIC X(14) VALUE 'BALANCE'.
       01  DETAIL-LINE.
           05  FILLER        PIC X     VALUE SPACE.
           05  CUST-NAME     PIC X(20).
           05  CUST-BAL      PIC $$,$$$,$$9.99-.
       01  TOTAL-LINE.
           05  FILLER        PIC X(21) VALUE ' TOTAL'.
           05  TOT-BAL       PIC $$,$$$,$$9.99-.
```
````

Without more input, every field shows a value that fills its picture. Edited amounts get up to three rows: the largest value, a small value (to show zero suppression) and a negative one.

### Your own test values

A ` ```cobol-sample ` block right after the preview block (text between them is fine, another code block is not) gives real values. One row is one printed line, in output order, and the panel shows only the records the rows name:

````markdown
```cobol-sample
HEADING-1
DETAIL-LINE: CUST-NAME = ACME SUPPLY CO, CUST-BAL = -1234.5
DETAIL-LINE: CUST-NAME = ZENITH LTD,     CUST-BAL = 98.76
TOTAL-LINE:  TOT-BAL = -1135.74
```
````

![The example above in Reading view: the panel under the COBOL block prints each record with its length and a column ruler, using the sample block's values](docs/screenshots/cobol-preview.png)

- Fields a row doesn't name use their `VALUE`, otherwise the largest generated value.
- Values are plain text up to the next comma. Use `"…"` for commas or leading and trailing spaces. Numbers move into the field the way COBOL `MOVE` does (decimal point alignment, truncation).
- Fields inside `OCCURS` are written `NAME(n)`.
- Only the first sample block counts.

### Choosing records

Without a sample block, the panel shows records that look like print lines: they have a numeric-edited picture or a `FILLER` with a `VALUE`, and only `DISPLAY` items. The footer says how many records were skipped. To choose records yourself, write ` ```cobol preview=HEADING-1,DETAIL-LINE `. Named records always show, and their non-`DISPLAY` fields print as `#`. A sample block overrides the list.

### Warnings

The preview follows IBM Enterprise COBOL for z/OS rules. When it can't be sure, it warns instead of printing something the compiler wouldn't. Warnings are listed under the lines: **Sample line N** for the sample block, **Line N** for the COBOL block. They cover:

- `COPY` not expanded, `EXEC` without `END-EXEC`, fields with no enclosing `01`;
- `OCCURS DEPENDING ON` (the maximum is used), `REDEFINES` larger than the original, `SYNC` on binary items (ignored), `P` scaling on `COMP` sizes, more than 18 binary digits;
- sample values that are too long, lose digits or lose their sign;
- `HIGH-VALUES` and `LOW-VALUES`, shown as `·`, and fields that aren't `DISPLAY`, shown as `#`.

### Limits

It is a layout preview, not a compiler or an interpreter. Nothing in the PROCEDURE DIVISION runs, and the preview doesn't check your program.

- `COPY` members aren't resolved. Only the block itself is read.
- Not supported: `DECIMAL-POINT IS COMMA`, `CURRENCY SIGN` other than `$`, Report Writer, national and DBCS pictures, floating-point.
- Blocks at the top level of a note, in callouts and in blockquotes get a panel. Blocks in lists don't, though they are still highlighted.
- Blocks over 5,000 lines show "too large to preview". Records over 32,760 bytes or fields (the largest QSAM record) are not shown, with a warning.
- Wide records scroll sideways inside the panel.
- In Live Preview and Source mode the panel updates as you type. In Reading view it updates after you save the note, when only the sample block changed.

## SORT preview

See how a DFSORT step reads your records and what it writes, without submitting the job. Put the input records in a ` ```sortin ` block, then add `preview` to the opening fence of the ` ```jcl ` block that sorts them:

````markdown
```sortin
SMITH     JOHN      00120Y
adams     mary      00050Y
JONES     PAT       0012}N
BROWN     ALEX      00300Y
```

```jcl preview
//STEP010  EXEC PGM=SORT
//SORTIN   DD DSN=MY.CUSTOMER.FILE,DISP=SHR
//SORTOUT  DD SYSOUT=*
//SYSIN    DD *
  INCLUDE COND=(26,1,CH,EQ,C'Y')
  SORT FIELDS=(21,5,ZD,D,1,10,CH,A)
/*
```
````

A panel under the JCL block shows, for every SORT step:

- **SORTIN**: the input records with a column ruler. Every field the control statements read is coloured, with a legend (`21,5,ZD,D` · SORT key 1 · columns 21–25 · zoned decimal, descending). Records that INCLUDE, OMIT, SKIPREC or STOPAFT leave out are struck through.
- **How each record's fields read**: a table with each field's value as DFSORT sees it (`0012}` in a ZD field is −120) and whether INCLUDE or OMIT keeps the record.
- **After INREC**, when there is an INREC: the reformatted records, with the SORT keys marked there, since their positions refer to the new layout.
- **SORTOUT** and every OUTFIL file: the output records.

![A SORT job in Reading view: the panel colours the INCLUDE field and both SORT keys in the input records, strikes through the record INCLUDE leaves out, lists each record's field values in a table, then shows SORTOUT in key order](docs/screenshots/sort-preview.png)

### Where the records come from

- **In-stream data:** `//SORTIN DD *` followed by the records, in the job itself. In-stream records are 80 bytes, like cards.
- **A ` ```sortin ` block:** used for a SORTIN that names a dataset. The panel uses the nearest ` ```sortin ` block above the JCL block, so several jobs can share one block; a ` ```sortin ` block right after the JCL block also works. To feed a dataset its own records, name it on the fence: ` ```sortin dsn=MY.CUSTOMER.FILE `.
- **An earlier step:** when a step reads a dataset that an earlier step in the same block wrote (`DSN=&&TEMP`), it gets that step's output.

Records are fixed length. Their length is the longest line in the block, or `lrecl=` on the fence (` ```sortin lrecl=80 `), or `LRECL=` on the SORTIN DD statement. Shorter lines are padded with blanks.

A ` ```jcl preview ` block with no `//` statements is read as bare control statements, handy for trying out a SORT statement:

````markdown
```jcl preview
  SORT FIELDS=(1,10,CH,A)
  SUM FIELDS=NONE
```
````

### What it runs

The preview follows IBM DFSORT for z/OS, in DFSORT's order: SKIPREC, INCLUDE/OMIT, STOPAFT, INREC, SORT/MERGE/COPY, SUM, OUTREC, OUTFIL.

- **Statements:** `SORT`, `MERGE`, `OPTION` (`COPY`, `EQUALS`, `SKIPREC`, `STOPAFT`, `ZDPRINT`), `INCLUDE`, `OMIT`, `INREC`, `OUTREC`, `SUM`, `OUTFIL`, `END`. Columns 1–71, labels in column 1, `*` comments, continuation after a trailing comma.
- **Formats:** `CH`, `AC`, `ZD`, `PD`, `BI`, `FI`, `FS`/`CSF`, `UFF`, `SFF`, and `SS` substring searches.
- **Conditions:** `EQ`, `NE`, `GT`, `GE`, `LT`, `LE` against `C'…'`, `X'…'`, numbers or another field; `AND`/`OR` (`&`/`|`) with parentheses; `FORMAT=`.
- **Reformatting:** `BUILD`, `FIELDS` and `OVERLAY` with `p,l`, `c:` columns, `C'…'`, `nX`, `nZ`, `X'…'`, `TRAN=LTOU`/`UTOL`, `SEQNUM`, edits with `EDIT=(…)` and `M11`, `LENGTH=`.
- **SUM:** `FIELDS=NONE` and totals of `ZD`, `PD`, `BI`, `FI`, `FS` fields. An overflowing total leaves the records unsummed, as DFSORT does.
- **OUTFIL:** `FNAMES`, `FILES`, `INCLUDE`, `OMIT`, `BUILD`/`OUTREC`/`OVERLAY`, `SAVE`, `SPLIT`, `STARTREC`, `ENDREC`, `HEADER1`, `TRAILER1` (text and `COUNT`), `NODETAIL`, `REMOVECC`.

Things that surprise people on z/OS show up as they would there:

- Characters sort in **EBCDIC** order (code page 037): blank, punctuation, lowercase, uppercase, then digits.
- ZD fields read the digit half of each byte: `0012}` is −120 and a typed `-12` is just 12.
- A statement starting in column 1 is read as a label, and text past column 71 is ignored.
- Report OUTFILs get a carriage-control character in column 1 unless you add `REMOVECC`.
- Positions after INREC refer to the reformatted record, and every field is checked against the record length at its stage.

![An OUTFIL report: the ACTIVE file gets a header, the reformatted records, a COUNT trailer and a '1' carriage-control character in column 1; OTHERS gets the record the first OUTFIL left out with SAVE](docs/screenshots/sort-outfil.png)

### Warnings

When DFSORT would stop with an error, the panel shows the input, the error and no output. When a statement is valid but the preview can't run it, it says so and shows no output either: no output beats wrong output. It also notes equal keys without `OPTION EQUALS` (z/OS may order or keep them differently), unsorted MERGE input, edits that drop a minus sign, and characters with no EBCDIC byte.

![Control statements with two mistakes: SORT in column 1 is read as a label, and a CH field is compared with a number. The panel shows the input, both errors and no output](docs/screenshots/sort-errors.png)

### Limits

- Not supported: variable-length records (`RECFM=VB`), `IFTHEN`, `JOINKEYS`, `ALTSEQ`, `SIGNS=`, `TO=` conversions, edit masks other than `M11`, date and time formats, `HEADER2`/`SECTIONS`, ICETOOL, and control statements in a dataset (`//SYSIN DD DSN=…`).
- Symbols (`&HLQ`) and procedures aren't expanded; `EXEC SORT` and `EXEC ICEMAN` count as SORT steps.
- Up to 2,000 input records per step; blocks over 5,000 lines show "too large to preview".
- The same views and update rules as the layout preview apply: panels in all three views, also in callouts and blockquotes, not in lists.

## Privacy and security

Community plugins run with the same access as Obsidian itself, so it's worth knowing what this one does:

- **No network access.** The plugin makes no network requests and has no telemetry, analytics or accounts.
- **Reads only what it draws.** It works on the text of `cobol` and `jcl` code blocks as Obsidian displays them. For a `preview` block it also reads the note the block is in, to find the `cobol-sample` or `sortin` blocks that go with it, and listens for changes to that note so the panel stays current. It doesn't read other notes, scan your vault or touch files outside it.
- **Stores only its settings**, in the plugin's own `data.json` inside your vault. The file is checked on load: unknown or invalid values are ignored and fall back to defaults.
- **No Node or Electron APIs**, only standard browser features, which is also why it works on mobile.
- **No HTML built from strings.** Code text is always inserted as plain text, so a code block can't inject markup or scripts.
- **One bundled library:** the COBOL mode from `@codemirror/legacy-modes` (MIT), the same one Obsidian's editor uses. Nothing is downloaded at runtime.

You can check that a release is exactly what this repository builds. Every release is built by GitHub Actions from its tag, with a signed [build provenance attestation](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations) for `main.js` and `styles.css`. To verify a downloaded file with the [GitHub CLI](https://cli.github.com/):

```bash
gh attestation verify main.js -R nickolaij94/obsidian-mainframe-code
```

Found a security problem? Please report it privately through [GitHub's security advisories](https://github.com/nickolaij94/obsidian-mainframe-code/security/advisories/new) rather than in a public issue.

## Installation

Until the plugin is in the Community plugins directory:

1. Download `main.js`, `manifest.json` and `styles.css` from the latest [release](https://github.com/nickolaij94/obsidian-mainframe-code/releases).
2. Put them in `<your vault>/.obsidian/plugins/mainframe-code-blocks/`.
3. In Obsidian, open **Settings → Community plugins**, then enable **Mainframe Code Blocks**.

## Development

```bash
npm install
npm run dev     # watch build: rewrites main.js on save
npm run build   # type-check + production build
npm run lint
npm test        # Vitest unit tests for the layout and SORT preview engines
```

How it works:

- Obsidian draws code blocks with two engines: Prism in Reading view, CodeMirror 6 in the editor. This plugin highlights both from **one line highlighter per block** (`src/highlight.ts`), so the views always match.
  - Reading view: a post-processor re-renders the block as spans (`src/render-block.ts`) and keeps it that way when Obsidian's own Prism pass redraws it.
  - Editor: a CodeMirror view plugin (`src/guides/editor.ts`) adds the same classes as decorations.
- COBOL tokens come from the classic CodeMirror COBOL mode (`@codemirror/legacy-modes`, MIT), the same one Obsidian's editor uses, run one line at a time. JCL has its own highlighter (`src/jcl/highlighter.ts`).
- The layout preview engine (`src/preview/`) and the SORT preview engine (`src/sort/`) are plain TypeScript with no Obsidian or CodeMirror imports, so they are unit tested. Thin adapters draw their panels in Reading view and in the editor.
- Guides are 1px background images at `Nch` (`styles.css`).

## License

[0-BSD](LICENSE)
