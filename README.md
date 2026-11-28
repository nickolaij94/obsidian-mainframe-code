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
| Guide strength               | 55%                 | How visible the guide lines are.                              |
| Custom guide colour          | Off                 | Use your own colour instead of the theme's faint text colour. |
| Shrink to fit                | On                  | Shrink the code font in narrow views so 80 columns fit.       |
| Smallest font size           | 9px                 | Shrink to fit never goes below this. Can make even smaller.   |
| More COBOL / JCL fence names | `cbl, cob, cpy` / – | Extra fence names for each language.                          |

## Privacy and security

Community plugins run with the same access as Obsidian itself, so it's worth knowing what this one does:

- **No network access.** The plugin makes no network requests and has no telemetry, analytics or accounts.
- **Reads only what it draws.** It works on the text of `cobol` and `jcl` code blocks as Obsidian displays them. It doesn't read other notes, scan your vault or touch files outside it.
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
```

How it works:

- Obsidian draws code blocks with two engines: Prism in Reading view, CodeMirror 6 in the editor. This plugin highlights both from **one line highlighter per block** (`src/highlight.ts`), so the views always match.
  - Reading view: a post-processor re-renders the block as spans (`src/render-block.ts`) and keeps it that way when Obsidian's own Prism pass redraws it.
  - Editor: a CodeMirror view plugin (`src/guides/editor.ts`) adds the same classes as decorations.
- COBOL tokens come from the classic CodeMirror COBOL mode (`@codemirror/legacy-modes`, MIT), the same one Obsidian's editor uses, run one line at a time. JCL has its own highlighter (`src/jcl/highlighter.ts`).
- Guides are 1px background images at `Nch` (`styles.css`).

## License

[0-BSD](LICENSE)
