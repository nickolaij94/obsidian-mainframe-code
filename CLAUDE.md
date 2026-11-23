# Mainframe Code (Obsidian plugin)

Obsidian plugin that adds syntax highlighting and column guide lines to ` ```cobol ` and ` ```jcl ` fenced code blocks.

- **Plan and research:** [docs/PLAN.md](docs/PLAN.md). Read it before starting work; follow its phases in order. The original lives in the author's main vault, but this repo copy is the working version.
- **Template conventions** (build, lint, manifest rules, release): @AGENTS.md
- **Phase 0 findings** (syntax-tree node names, DOM classes, layout facts): [docs/phase0-notes.md](docs/phase0-notes.md). Read before touching the editor code.

## Status

- **Current phase:** 4 – Settings and polish (settings tab, aliases, mobile test, README with screenshots).
- **Phase 1 (column guides) – done.** Checked in all three views with the default theme and AnuPpuccin. COBOL/JCL lines never wrap; in narrow views the code font shrinks so 80 columns fit (`src/guides/fit.ts`, min 9px). The user chose this over sideways scrolling in the editor.
- **Phase 2 (COBOL highlighting) – done.** All three views use one tokenizer (the classic CodeMirror COBOL mode from `@codemirror/legacy-modes`, run **per line** with fresh state so continued literals end at col 72) and one segment builder (`src/cobol/segments.ts`). Reading view renders spans and re-renders if Obsidian's Prism pass overwrites them; the editor applies the same classes as mark decorations over Obsidian's own COBOL colours. Colours: `mfc-t-*` token and `mfc-seq/ind/id` area rules in `styles.css`, using the theme's `--code-*` variables. 

- **Phase 3 (JCL highlighting) – done.** `src/jcl/highlighter.ts` is a stateful line highlighter: in-stream data after `DD *` (ends at `/*` or `//`) and `DD DATA` (ends only at the delimiter), `DLM=`, operands continued after a trailing comma, strings continued past col 71, IF/THEN/ELSE/ENDIF, JES2 `/*` statements, `&SYM.` and `&&TEMP`. Checked on IEFBR14, IDCAMS, SORT and compile/link jobs.
- **Shared pipeline:** `src/highlight.ts` gives one `LineHighlighter` per block (COBOL stateless, JCL stateful). Reading view (`src/render-block.ts`) renders spans and re-renders if Obsidian's Prism pass overwrites them; the editor (`src/guides/editor.ts`) applies the same classes as marks and, for stateful highlighters, replays the block from its fence when drawing starts mid-block.

## Layout

- `src/main.ts` – plugin entry.
- `src/languages.ts` – fence names/aliases (`cbl`, `cob`, `cpy` → COBOL).
- `src/guides/` – column guides: `reading.ts` (post-processor + per-block child), `editor.ts` (ViewPlugin), `fit.ts` (shrink-to-fit).
- `src/highlight.ts` – `LineHighlighter` interface and `createHighlighter(lang)`.
- `src/render-block.ts` – Reading view renderer for any language.
- `src/cobol/` – COBOL: `tokenize.ts`, `areas.ts` (column areas, indicator col 7), `segments.ts` (token + area classes per line).
- `src/jcl/highlighter.ts` – JCL.
- `src/dev/phase0-report.ts` – dev-only report command; remove before release.
- `styles.css` – guides, shrink-to-fit and token colours.
- `npm run dev` – watch build (rewrites `main.js`); `npm run build` – type-check + production build; `npm run lint`.

## Test vault

- Dev vault: a separate test vault (path in `CLAUDE.local.md`). Never test in your real vault.
- The dev vault's `.obsidian\plugins\mainframe-code` folder is a **junction** to this repo, so a rebuild is picked up immediately (with the Hot-Reload plugin installed in the dev vault). Don't delete or recreate that folder as if it were a copy.
- Sample notes in `Samples\`: `COBOL sample`, `JCL sample`, `Guide check` (rulers, alias and callout cases), `COBOL indicators` (`*`, `/`, `-`, `D`, continued literal), `JCL jobs` (IEFBR14, IDCAMS, SORT, compile/link).
- The user verifies visually and sends screenshots; I can't see Obsidian.

## Verifying changes

Obsidian renders code blocks with two engines, so check every visible change in all three views:

1. **Reading view** – PrismJS (`<pre><code class="language-xxx">`), which runs *after* post-processors.
2. **Live Preview** – CodeMirror 6 (`.cm-line.HyperMD-codeblock`), cursor both inside and outside the block.
3. **Source mode** – CodeMirror 6, raw markdown.

Also check the callout sample (renders like Reading view even in Live Preview), both themes (default, AnuPpuccin), and a narrow window. Column guides must line up exactly at the columns listed in PLAN.md §4.

## Rules

- Keep `isDesktopOnly: false`: browser APIs only, no Node APIs.
- Plugin id `mainframe-code` must not contain "obsidian".
- Don't commit `main.js` (it's a build artifact; it's in `.gitignore`).
- Use Obsidian's DOM helpers (`createSpan`, `createFragment`, `setCssProps`); the lint rules require them. Note `document.createEl` *appends* to the document; use the global `createEl` for detached elements.
