# Mainframe Code Blocks (Obsidian plugin)

Obsidian community plugin that adds syntax highlighting and column guide lines to ` ```cobol ` and ` ```jcl ` fenced code blocks, and makes them look the same in Reading view, Live Preview and Source mode. TypeScript, bundled by esbuild into `main.js`.

- **Plugin id:** `mainframe-code-blocks` (also the plugin's folder name in a vault). Never change it after release; it must not contain "obsidian".
- **Repo:** `nickolaij94/obsidian-mainframe-code`.
- **Background reading:**
  - [docs/PLAN.md](docs/PLAN.md): the original research and plan (vision, fixed-format column reference in §4, phases, future ideas). Its "nothing is built yet" status is historical; phases 0–4 are done.
  - [docs/phase0-notes.md](docs/phase0-notes.md): how Obsidian renders code blocks (syntax-tree node names, DOM classes, layout facts). **Read before touching the editor code.**
  - `docs/phase0-reports/`: raw dumps behind those notes.

## Architecture

Obsidian renders code blocks with two engines, and the plugin hooks both:

1. **Reading view** (and code blocks inside callouts, even in Live Preview): PrismJS renders `<pre><code class="language-xxx">` and runs *after* markdown post-processors.
2. **Live Preview and Source mode**: CodeMirror 6 (`.cm-line.HyperMD-codeblock`).

**Shared pipeline.** `src/highlight.ts` creates one `LineHighlighter` per block: COBOL is stateless, JCL is stateful. Both engines use the same highlighter and the same CSS classes, so colours match everywhere.
- Reading view (`src/render-block.ts`, driven by `src/guides/reading.ts`) renders spans itself and re-renders if Prism later overwrites them.
- The editor (`src/guides/editor.ts`, a ViewPlugin) finds code blocks from the syntax tree, reads the language from the opening fence text, applies the same classes as mark decorations over Obsidian's own colours, and adds line classes for the guides. For stateful highlighters it replays the block from its fence when drawing starts mid-block.

**COBOL** (`src/cobol/`): `tokenize.ts` runs the classic CodeMirror COBOL mode from `@codemirror/legacy-modes` **per line with fresh state**, so a continued literal ends at column 72. `areas.ts` defines the column areas (sequence 1–6, indicator 7, ID area 73–80). `segments.ts` combines token and area classes per line. ` ```cobol-free ` (`free.ts`) gives COBOL colours without columns or guides.

**JCL** (`src/jcl/highlighter.ts`): a stateful line highlighter. It handles in-stream data after `DD *` (ends at `/*` or `//`) and `DD DATA` (ends only at the delimiter), `DLM=`, operands continued after a trailing comma, strings continued past column 71, IF/THEN/ELSE/ENDIF, JES2 `/*` statements, `&SYM.` and `&&TEMP`.

**Column guides and fit** (`src/guides/`): COBOL/JCL lines never wrap. In narrow views the code font shrinks so 80 columns fit (`fit.ts`, minimum size from settings, default 9px). This was chosen deliberately over sideways scrolling in the editor.

**Layout preview** (`src/preview/`): shows printed report lines under a ` ```cobol preview ` block, built from its data definitions (design: `docs/superpowers/specs/2026-11-28-layout-preview-design.md`). The **engine** is pure TypeScript and must not import `obsidian`, `@codemirror/*`, `src/settings.ts` or `src/languages.ts`, so it is unit tested and can later feed an interpreter: `source.ts` (extracts DATA DIVISION text with a line map; the seam for future copybooks), `tokenize.ts` and `parse.ts` (data items), `picture.ts` (PICTURE model and numeric editing), `layout.ts` (offsets, OCCURS), `samples.ts` (generated values and `cobol-sample` rows), `model.ts` (records and samples to panel lines and warnings), `blocks.ts` (fence parsing, pairing a block with its sample block), `types.ts`. The **adapters** are `reading.ts` (Reading view: reads the fence line through `getSectionInfo`, and rebuilds on `metadataCache` `changed` so a sample-only edit doesn't leave a stale panel), `editor.ts` (a CodeMirror StateField with block widgets) and `panel.ts` (DOM). Editing rules follow IBM Enterprise COBOL for z/OS; when unsure, warn rather than print something the compiler wouldn't. v1 skips fences in callouts, blockquotes and lists.

**SORT preview** (`src/sort/`): runs the DFSORT steps of a ` ```jcl preview ` block over records from ` ```sortin ` blocks (nearest above first, `dsn=` picks one per dataset), in-stream `//SORTIN DD *` data or an earlier step's output, and shows the input with the fields marked, a table of how they read, the INREC layout and every output. Like the layout engine it is **pure TypeScript** (same import rules) and unit tested in `test/sort/`: `ebcdic.ts` (code page 037: CH order, ZD/PD bytes), `operands.ts` (operand syntax tree), `control.ts` (card images to statements to a `SortProgram`; keeps DFSORT errors, unsupported features and notes apart), `fields.ts` (formats, numeric decode/encode), `run.ts` (DFSORT's order: SKIPREC, INCLUDE/OMIT, STOPAFT, INREC, SORT/MERGE/COPY, SUM, OUTREC, OUTFIL; static length checks per stage), `jcl.ts` (steps, DDs, in-stream data, same rules as the highlighter), `model.ts` (panel model). Rules follow IBM DFSORT for z/OS; an error or an unsupported statement means no output, never a guessed one. The shared adapters pick the engine in `src/preview/build.ts` (`modelFor`); `panel.ts` draws both kinds of panel; `blocks.ts` pairs JCL preview blocks with their `sortin` blocks.

**Column ruler** (`src/guides/ruler.ts`; `makeRuler` in `src/ruler.ts`): an optional `----+----1` line above fixed-format blocks, from the **Column ruler** setting or the `ruler` fence word. Never for `cobol-free`. Shared with the preview panel.

**Settings** (`src/settings.ts`): Obsidian's declarative settings API (1.13+, hence `minAppVersion` 1.13.0). Options: guides per language, column ruler, guide strength and colour, shrink to fit with a minimum size, extra fence names. Body-level settings (guide colour and strength, the `mfc-no-fit` class) are applied to **every window's** body, because since Obsidian 1.15 Settings opens in its own window and `activeDocument` would point there.

**Styles** (`styles.css`): guides, shrink to fit, and colours: `mfc-t-*` token classes and `mfc-seq` / `mfc-ind` / `mfc-id` area classes, built on the theme's `--code-*` variables.

### Files

- `src/main.ts`: plugin lifecycle; applies settings live.
- `src/languages.ts`: fence names and aliases (`cbl`, `cob`, `cpy` → COBOL, plus user aliases).
- `src/highlight.ts`: `LineHighlighter` interface and `createHighlighter(lang)`.
- `src/render-block.ts`: Reading view renderer for any language.
- `src/guides/`: `reading.ts` (post-processor and per-block child), `editor.ts` (ViewPlugin), `fit.ts` (shrink to fit).
- `src/cobol/`, `src/jcl/`: language rules (above).
- `src/preview/`: layout preview engine and the shared preview adapters (above). Tests in `test/preview/`.
- `src/sort/`: SORT preview engine (above). Tests in `test/sort/`.
- `src/ruler.ts`: `makeRuler`, shared by the column ruler and the preview panel.
- `src/settings.ts`: settings model, validation and tab.
- `scripts/screenshots.mjs`, `scripts/screenshot-settings.mjs`: README screenshots (see Testing).

## Build and tooling

- npm and esbuild; Node 20 or later (CI lints on Node 20, 22 and 24).
- `npm install`, then `npm run dev` (watch build, rewrites `main.js`), `npm run build` (type-check and production build), `npm run lint`, `npm test` (Vitest, tests in `test/`; they cover the engine and need no Obsidian).
- Lint uses `eslint-plugin-obsidianmd`, the same rules as Obsidian's automated release review. CI builds, runs `npm test` and lints every push.
- The `obsidian` type package is pinned to an exact version; bump it on purpose, not via `latest`.

## Rules

- **Mobile-safe:** keep `isDesktopOnly: false`. Browser APIs only, no Node or Electron APIs.
- **No network, no telemetry**, no remote code. The plugin only reads the code blocks it renders.
- **Settings are untrusted** (`data.json` can be hand-edited or synced): every field goes through `sanitizeSettings` on load and on every apply. Add new settings there with a type check and range.
- **DOM:** never build HTML from strings. Use Obsidian's helpers (`createSpan`, `createFragment`, `setCssProps`, `createSpan({ text })` for code text); the lint rules require them. `document.createEl` *appends* to the document; use the global `createEl` for detached elements.
- **Clean up on unload:** use `this.register*` helpers, disconnect observers, remove body classes and CSS variables from every window.
- **Performance:** a block's highlighting must not slow typing. Known weak spots: the JCL highlighter replays a block from its fence on each redraw (could be cached per block), and tokenizers are quadratic on pathologically long single lines.
- UI text in sentence case; **bold** for UI labels; arrows for navigation (**Settings → Community plugins**).
- Don't commit `main.js` (build artifact, in `.gitignore`).

## Testing

- Use a **separate dev vault**, never a real one. Link or clone the repo into `<dev vault>/.obsidian/plugins/mainframe-code-blocks/` and install the Hot-Reload plugin so rebuilds load at once. If that folder is a link to the repo, don't delete or recreate it as if it were a copy.
- Useful sample notes: plain COBOL and JCL; column-ruler lines; aliases (`cbl`, `cobol-free`); a code block inside a callout; COBOL indicators (`*`, `/`, `-`, `D`, a continued literal); typical JCL jobs (IEFBR14, IDCAMS, SORT, compile/link).
- Agents can't see Obsidian. Ask the user for screenshots, or use `scripts/screenshots.mjs`, which drives a running Obsidian started with `--remote-debugging-port=9222` and uses only the window with the dev vault open. The window must be visible (not minimized) or Reading view won't render. Only start Obsidian with that flag for screenshots.

### Verifying a visible change

Check all three views:

1. **Reading view**.
2. **Live Preview**, with the cursor both inside and outside the block.
3. **Source mode**.

Also check the callout sample, the default theme and AnuPpuccin, and a narrow window. Guides must line up exactly at the columns in PLAN.md §4.

Still open: a test on a phone.

## Releasing

- Bump `version` in `manifest.json` (SemVer) and map it to the minimum app version in `versions.json` (`npm version` runs `version-bump.mjs`). Keep `minAppVersion` accurate when using newer APIs.
- Push a tag that exactly matches the version, with no leading `v`. The release workflow builds in GitHub Actions, attests build provenance for `main.js`/`styles.css`, and creates a **draft** release with `main.js`, `manifest.json` and `styles.css`. Review it, then publish. Prefer this over uploading a locally built file.
- GitHub Actions are pinned to commit SHAs; keep new ones pinned too.
- Manifest requirements are checked by https://github.com/obsidianmd/obsidian-releases/blob/master/.github/workflows/validate-plugin-entry.yml

## References

- API documentation: https://docs.obsidian.md
- Developer policies: https://docs.obsidian.md/Developer+policies
- Plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- Style guide: https://help.obsidian.md/style-guide
