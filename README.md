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

## Privacy and security

Community plugins run with the same access as Obsidian itself, so it's worth knowing what this one does:

- **No network access.** The plugin makes no network requests and has no telemetry, analytics or accounts.
- **Reads only what it draws.** It works on the text of `cobol` and `jcl` code blocks as Obsidian displays them. For a `preview` block it also reads the note the block is in, to find the `cobol-sample` block that follows, and listens for changes to that note so the panel stays current. It doesn't read other notes, scan your vault or touch files outside it.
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
npm test        # Vitest unit tests for the layout preview engine
```

How it works:

- Obsidian draws code blocks with two engines: Prism in Reading view, CodeMirror 6 in the editor. This plugin highlights both from **one line highlighter per block** (`src/highlight.ts`), so the views always match.
  - Reading view: a post-processor re-renders the block as spans (`src/render-block.ts`) and keeps it that way when Obsidian's own Prism pass redraws it.
  - Editor: a CodeMirror view plugin (`src/guides/editor.ts`) adds the same classes as decorations.
- COBOL tokens come from the classic CodeMirror COBOL mode (`@codemirror/legacy-modes`, MIT), the same one Obsidian's editor uses, run one line at a time. JCL has its own highlighter (`src/jcl/highlighter.ts`).
- The layout preview engine (`src/preview/`) is plain TypeScript with no Obsidian or CodeMirror imports, so it is unit tested. Thin adapters draw its panel in Reading view and in the editor.
- Guides are 1px background images at `Nch` (`styles.css`).

## License

[0-BSD](LICENSE)
