# Mainframe Code Blocks (Obsidian plugin)

Obsidian plugin that adds syntax highlighting and column guide lines to ` ```cobol ` and ` ```jcl ` fenced code blocks.

- **Plan and research:** [docs/PLAN.md](docs/PLAN.md). Read it before starting work; follow its phases in order. The original lives in the author's main vault, but this repo copy is the working version.
- **Names:** GitHub repo `nickolaij94/obsidian-mainframe-code` (private until release); plugin name "Mainframe Code Blocks", plugin id `mainframe-code-blocks` (the id is the vault folder name; never change it after release). Local paths are in `CLAUDE.local.md` (not in git).
- **Template conventions** (build, lint, manifest rules, release): @AGENTS.md
- **Phase 0 findings** (syntax-tree node names, DOM classes, layout facts): [docs/phase0-notes.md](docs/phase0-notes.md). Read before touching the editor code.

## Status

- **Current phase:** 5 – Release (GitHub release, make the repo public, submit to the Obsidian Community site). Phase 4 left open: a mobile test on a phone.
- **Phase 1 (column guides) – done.** Checked in all three views with the default theme and AnuPpuccin. COBOL/JCL lines never wrap; in narrow views the code font shrinks so 80 columns fit (`src/guides/fit.ts`, min 9px). The user chose this over sideways scrolling in the editor.
- **Phase 2 (COBOL highlighting) – done.** All three views use one tokenizer (the classic CodeMirror COBOL mode from `@codemirror/legacy-modes`, run **per line** with fresh state so continued literals end at col 72) and one segment builder (`src/cobol/segments.ts`). Reading view renders spans and re-renders if Obsidian's Prism pass overwrites them; the editor applies the same classes as mark decorations over Obsidian's own COBOL colours. Colours: `mfc-t-*` token and `mfc-seq/ind/id` area rules in `styles.css`, using the theme's `--code-*` variables. 

- **Phase 3 (JCL highlighting) – done.** `src/jcl/highlighter.ts` is a stateful line highlighter: in-stream data after `DD *` (ends at `/*` or `//`) and `DD DATA` (ends only at the delimiter), `DLM=`, operands continued after a trailing comma, strings continued past col 71, IF/THEN/ELSE/ENDIF, JES2 `/*` statements, `&SYM.` and `&&TEMP`. Checked on IEFBR14, IDCAMS, SORT and compile/link jobs.
- **Shared pipeline:** `src/highlight.ts` gives one `LineHighlighter` per block (COBOL stateless, JCL stateful). Reading view (`src/render-block.ts`) renders spans and re-renders if Obsidian's Prism pass overwrites them; the editor (`src/guides/editor.ts`) applies the same classes as marks and, for stateful highlighters, replays the block from its fence when drawing starts mid-block.

- **Phase 4 (settings and polish) – done.** Declarative settings tab (`src/settings.ts`, Obsidian 1.13+ API, so `minAppVersion` is 1.13.0): guides per language, guide strength/colour, shrink to fit + minimum size, extra fence names. ` ```cobol-free ` = COBOL colours without columns (`src/cobol/free.ts`). Body-level settings (guide colour/strength, `mfc-no-fit`) are applied to **every window's** body, because since Obsidian 1.15 Settings opens in its own window and `activeDocument` would point there. README has real screenshots in `docs/screenshots/`.

- **Security review (2026-11-26):** settings from `data.json` are untrusted and go through `sanitizeSettings` (`src/settings.ts`) on load and on every apply; keep it that way for new settings. CI actions are pinned to commit SHAs. Remaining dev-only advisories and open decisions (commit email, personal paths in docs, GitHub security features) are in the vault note "COBOL-JCL Plugin - Security Review".

## Layout

- `src/main.ts` – plugin entry.
- `src/languages.ts` – fence names/aliases (`cbl`, `cob`, `cpy` → COBOL).
- `src/guides/` – column guides: `reading.ts` (post-processor + per-block child), `editor.ts` (ViewPlugin), `fit.ts` (shrink-to-fit).
- `src/highlight.ts` – `LineHighlighter` interface and `createHighlighter(lang)`.
- `src/render-block.ts` – Reading view renderer for any language.
- `src/cobol/` – COBOL: `tokenize.ts`, `areas.ts` (column areas, indicator col 7), `segments.ts` (token + area classes per line).
- `src/jcl/highlighter.ts` – JCL.
- `src/settings.ts` – settings model and tab; `src/main.ts` applies them live.
- `scripts/screenshots.mjs`, `scripts/screenshot-settings.mjs` – README screenshots from a running Obsidian started with `--remote-debugging-port=9222` (window must be visible, not minimized, or Reading view won't render).
- `styles.css` – guides, shrink-to-fit and token colours.
- `npm run dev` – watch build (rewrites `main.js`); `npm run build` – type-check + production build; `npm run lint`.

## Test vault

- Dev vault: a separate test vault (path in `CLAUDE.local.md`). Never test in your real vault.
- The dev vault's `.obsidian\plugins\mainframe-code-blocks` folder is a **junction** to this repo, so a rebuild is picked up immediately (with the Hot-Reload plugin installed in the dev vault). Don't delete or recreate that folder as if it were a copy.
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
- Plugin id `mainframe-code-blocks` must not contain "obsidian".
- Don't commit `main.js` (it's a build artifact; it's in `.gitignore`).
- Use Obsidian's DOM helpers (`createSpan`, `createFragment`, `setCssProps`); the lint rules require them. Note `document.createEl` *appends* to the document; use the global `createEl` for detached elements.
