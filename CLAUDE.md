# Mainframe Code (Obsidian plugin)

Obsidian plugin that adds syntax highlighting and column guide lines to ` ```cobol ` and ` ```jcl ` fenced code blocks.

- **Plan and research:** [docs/PLAN.md](docs/PLAN.md). Read it before starting work; follow its phases in order. The original lives in the author's main vault, but this repo copy is the working version.
- **Template conventions** (build, lint, manifest rules, release): @AGENTS.md
- **Current phase:** 2 – COBOL highlighting. Phase 1 (column guides) is done: checked in all three views with the default theme and AnuPpuccin. COBOL/JCL lines never wrap; in narrow views the code font shrinks so 80 columns fit (`src/guides/fit.ts`, min 9px) — the user chose this over sideways scrolling in the editor. Guide test note: `Samples/Guide check.md` in the dev vault. Phase 0 findings (node names, DOM classes, layout facts): [docs/phase0-notes.md](docs/phase0-notes.md). Read it before touching the editor code.

## Layout

- `src/main.ts` – plugin entry (class extending `Plugin`); `src/settings.ts` – settings tab.
- `styles.css` – column guides and token colours.
- `npm run dev` – watch build (rewrites `main.js`); `npm run build` – type-check + production build; `npm run lint`.

## Test vault

- Dev vault: a separate test vault (path in `CLAUDE.local.md`). Never test in your real vault.
- The dev vault's `.obsidian\plugins\mainframe-code` folder is a **junction** to this repo, so a rebuild is picked up immediately (with the Hot-Reload plugin installed in the dev vault). Don't delete or recreate that folder as if it were a copy.
- Sample notes: the dev vault's `Samples\` folder (COBOL and JCL, including a code block inside a callout).

## Verifying changes

Obsidian renders code blocks with two engines, so check every visible change in all three views:

1. **Reading view** – PrismJS (`<pre><code class="language-xxx">`, `.token.*` spans).
2. **Live Preview** – CodeMirror 6 (`.cm-line.HyperMD-codeblock`), cursor both inside and outside the block.
3. **Source mode** – CodeMirror 6, raw markdown.

Also check the callout sample (renders like Reading view even in Live Preview), and both light and dark themes. Column guides must line up exactly at the columns listed in PLAN.md §4.

## Rules

- Keep `isDesktopOnly: false`: browser APIs only, no Node APIs.
- Plugin id `mainframe-code` must not contain "obsidian".
- Don't commit `main.js` (it's a build artifact; it's in `.gitignore`).
