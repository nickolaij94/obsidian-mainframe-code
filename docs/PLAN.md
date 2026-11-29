---
title: COBOL-JCL Plugin - Research and Plan
type: spec
status: draft
created: 2026-11-21
updated: 2026-11-21
tags: [project, obsidian-plugin, cobol, jcl, mainframe, research]
---

# COBOL-JCL Plugin - Research and Plan

An Obsidian plugin for COBOL and JCL developers. The first goal is **syntax highlighting** and **column guide lines** in fenced code blocks (` ```cobol ` and ` ```jcl `). Later goals add more help for mainframe work. Nothing is built yet.

## 1. Vision

Paste a COBOL program or a JCL job into a note and have it look the way it does in ISPF or a modern mainframe editor:
- keywords, literals, comments and areas are coloured
- the fixed-format columns are marked with thin vertical lines
- the result is the same in Reading view, Live Preview and Source mode

**Non-goals (v1):** compiling or running code, connecting to a mainframe, editing standalone `.cbl` or `.jcl` files, free-format COBOL.

## 2. How to start an Obsidian plugin project

### 2.1 Prerequisites
- **Node.js (LTS) + npm**, **Git**, a **GitHub account**, and an editor (VS Code).
- Plugins are written in **TypeScript**, bundled with **esbuild** into one `main.js`.
- A **separate dev vault** (for example `Documents\Plugin Dev Vault`). Do not develop inside your main vault: a broken build can affect a real vault.

### 2.2 Steps
1. On GitHub, open `obsidianmd/obsidian-sample-plugin` and click **Use this template** to create your own repo. The sample plugin is the official template: TypeScript, esbuild, ESLint and example code (ribbon icon, commands, settings tab, modal).
2. Clone your new repo into the dev vault's plugin folder:
   `<dev vault>\.obsidian\plugins\<plugin-id>\`
3. In that folder run `npm install`, then `npm run dev`. This starts a watcher that rebuilds `main.js` whenever you save.
4. In Obsidian: **Settings → Community plugins → turn off Restricted mode**, then enable your plugin.
5. Install the **Hot-Reload** plugin (pjeby) in the dev vault so the plugin reloads on rebuild without restarting Obsidian.
6. Open the dev tools with **Ctrl+Shift+I** for console logs and DOM inspection.
7. Edit `manifest.json`: set `id`, `name`, `description`, `author`, `minAppVersion`. Do not put the word "obsidian" in the id. Leave `isDesktopOnly: false` unless Node APIs are needed, so the plugin also works on mobile.

### 2.3 Plugin anatomy
| File | Purpose |
|---|---|
| `manifest.json` | id, name, version, minAppVersion, author |
| `main.ts` → `main.js` | Class extending `Plugin`. Setup in `onload()`, cleanup in `onunload()` |
| `styles.css` | Optional CSS, loaded automatically (column guides and token colours live here) |
| `data.json` | Created at runtime by `saveData()` for user settings |

### 2.4 Releasing (later)
1. Make a GitHub release whose tag matches the manifest version. Attach `main.js`, `manifest.json` and `styles.css` as assets.
2. Submit once through the **Obsidian Community** site (community.obsidian.md, launched May 2026). Connect your GitHub account there.
3. Every release is now **automatically reviewed** for security, code quality and policy compliance. Obsidian's ESLint plugin can run the same checks locally before release.
4. After you are accepted, a new GitHub release is all users need to get the update.

## 3. How code blocks work in Obsidian today

### 3.1 Two rendering engines
Obsidian draws code blocks with **two different engines**, so highlighting often differs between views:

| View | Engine | Notes |
|---|---|---|
| **Reading view** | **PrismJS** | Rendered HTML: `<pre><code class="language-xxx">` with `.token.*` spans |
| **Live Preview / Source mode** | **CodeMirror 6** (Obsidian's HyperMD markdown mode) | Each line of the block is its own `.cm-line.HyperMD-codeblock` element; tokens get `.cm-*` classes |

Code blocks inside callouts count as "rendered", so they look like Reading view even in Live Preview.

### 3.2 What COBOL and JCL get today
- **COBOL:** Prism supports `cobol`, so ` ```cobol ` should already be highlighted in **Reading view**. The editor engine supports far fewer languages, so Live Preview probably shows no colour. *Check this first (Phase 0).*
- **JCL:** neither Prism nor CodeMirror ships a JCL grammar. Nothing is highlighted in any view.
- **Columns:** no column guides exist in any view.

### 3.3 Plugin hooks for code blocks
| API | View | Use for this project |
|---|---|---|
| `registerMarkdownPostProcessor(fn)` | Reading view | Find `code.language-cobol` / `language-jcl` elements after render; add classes, guide lines, re-highlight |
| `registerMarkdownCodeBlockProcessor('jcl', fn)` | Reading view + Live Preview (when the cursor is outside the block) | Takes over rendering of the block. Simple, but you lose Obsidian's default look and copy button, and in Live Preview the block becomes a widget instead of editable text |
| `loadPrism()` | Reading view | Returns Obsidian's Prism instance. You can add `Prism.languages.jcl = {...}` and extend `Prism.languages.cobol` |
| `registerEditorExtension([...])` | Live Preview + Source | Registers CodeMirror 6 extensions. **ViewPlugin** for decorations that do not change layout (token colours, line classes for guides). **StateField** for block widgets |
| `@codemirror/legacy-modes/mode/cobol` | Editor | Ready-made COBOL `StreamParser` (MIT). Can tokenise code-block lines inside a ViewPlugin |

Existing plugins prove the pattern: Codeblock Customizer, Code Styler, Extended Code Highlight, and small language plugins (ABAP, ABAL, CRBasic, GDScript) all combine **CM6 decorations for the editor** with **a post-processor or Prism grammar for Reading view**. They are good reference code. No COBOL/JCL-specific plugin was found in the community directory, so the niche is open.

## 4. Fixed-format reference (what the guides must show)

### COBOL (fixed / reference format)
| Columns | Area | Content |
|---|---|---|
| 1–6 | Sequence area | Sequence numbers |
| 7 | Indicator area | `*` or `/` comment, `-` continuation, `D` debugging line |
| 8–11 | Area A | Division, section and paragraph headers, `FD`, `01`/`77` levels |
| 12–72 | Area B | Statements |
| 73–80 | Identification area | Ignored by the compiler |

**Guides at:** after col 6, after col 7, after col 11, after col 72.

### JCL
| Columns | Content |
|---|---|
| 1–2 | `//` (or `/*` delimiter, `//*` comment) |
| 3–10 | Name field (job, step or DD name, up to 8 characters) |
| 12+ | Operation (`JOB`, `EXEC`, `DD`), then operands |
| 4–16 | Where a continued operand must restart |
| 72 | Continuation character |
| 73–80 | Sequence numbers |

**Guides at:** after col 2, after col 10, after col 16 (continuation limit), after col 71, after col 72.

## 5. Technical approach (MVP)

1. **Column guides with CSS.** Code blocks use a monospace font, so `1ch` is one column. Draw guides with a `background-image: linear-gradient(...)` at `calc(Nch)` positions on:
   - Reading view: the `<code>` element (via the post-processor adding a class)
   - Editor: each `.HyperMD-codeblock` line, using a `Decoration.line({ class: 'cobol-cols' })` from a ViewPlugin
   All lines share the same left padding, so the guides line up.
2. **COBOL highlighting.**
   - Reading view: keep Prism's `cobol` grammar, and extend it to colour the sequence area, indicator column and identification area differently.
   - Editor: a ViewPlugin walks the syntax tree, finds code-block lines whose fence language is `cobol`, tokenises them with the legacy-modes COBOL parser, and applies `Decoration.mark` classes that reuse the theme's `.cm-keyword`, `.cm-string`, etc.
3. **JCL highlighting.** Write a small JCL grammar (the JCL language is small): `//name`, operations, keywords (`DSN=`, `DISP=`, `SPACE=`, `DCB=`…), symbolic parameters `&VAR`, comments `//*`, in-stream data (`DD *` until `/*`). Register it once as a Prism language and once as a CM6 `StreamParser` that share one token list.
4. **Settings tab.** Turn guides on or off per language, choose guide colour/opacity, and choose an alias list (for example `cbl`, `cob`, `cpy` → COBOL).

## 6. Feasibility

**Overall: very feasible.** The MVP uses documented APIs, a ready-made COBOL tokenizer, and a pattern that several published plugins already use. The hard parts are in the editor (Live Preview), not in Reading view.

### Should not be difficult
- Scaffolding, building and loading the plugin (the official template does it all).
- **Column guides in Reading view.** One post-processor plus CSS.
- **COBOL highlighting in Reading view.** Prism already ships `cobol`; we only extend it.
- **Registering a JCL Prism grammar** through `loadPrism()`.
- **Settings tab** and saving settings.
- Using the **theme's colours** so it works with AnuPpuccin and in light and dark mode.
- **Mobile support,** as long as only browser APIs are used.

### May be difficult
- **Finding code blocks in the editor.** Obsidian's HyperMD syntax tree is not well documented. You must read node names (fence begin, code lines, fence end) and work out the fence language yourself. Expect experimenting in the dev tools.
- **Two engines, one look.** Prism and CodeMirror produce different class names. Keeping Reading view and Live Preview the same takes a shared token map and careful CSS.
- **Guide alignment edge cases:**
  - themes or snippets that set a non-monospace code font
  - **tabs** in pasted code (one tab ≠ one column; convert to spaces or set `tab-size`)
  - **line wrapping** (a wrapped line breaks the column model; force `white-space: pre` and horizontal scrolling)
  - left padding, line numbers or gutters added by other plugins (Code Styler, Codeblock Customizer)
- **Conflicts with other code-block plugins** that decorate the same lines.
- **Performance on long programs.** A 3,000-line program in one note needs a ViewPlugin that only processes visible ranges.
- **Writing a good JCL grammar.** Continuation lines, quoted strings across lines, in-stream data and `PROC`/`INCLUDE` statements have many edge cases.
- **COBOL dialects** (Enterprise COBOL, embedded `EXEC SQL` / `EXEC CICS`, Micro Focus) and copybooks that are just a data division fragment.
- **Obsidian API changes.** CM6 internals can change between Obsidian versions (decorations inside tables once broke this way). Test against new releases.

## 7. Phases

| Phase | Scope | Done when |
|---|---|---|
| **0. Setup and spike** | Dev vault, repo from template, hot reload. Paste sample COBOL/JCL and record what each view shows today. Log the HyperMD syntax-tree nodes for a code block | Notes on current behaviour and node names |
| **1. Column guides** | COBOL and JCL guides in Reading view, then in Live Preview/Source | Guides line up in all three views with the default theme and AnuPpuccin |
| **2. COBOL highlighting** | Extend Prism COBOL; CM6 highlighting via legacy-modes; colour sequence, indicator and ID areas | Same colours in Reading view and editor |
| **3. JCL highlighting** | Shared JCL token rules → Prism + CM6 | Typical jobs (IEFBR14, IDCAMS, SORT, compile/link) highlight correctly |
| **4. Settings and polish** | Settings tab, aliases, mobile test, README with screenshots | Ready for a v1.0.0 release |
| **5. Release** | GitHub release, submit to Obsidian Community, pass automated review | Installable from Community plugins |

## 8. Future plans and goals

### Near term (v1.x) – make code blocks smarter
- ~~**Column ruler header**~~ like ISPF `COLS` (`----+----1----+----2…`) above a block, turned on per block or by setting. **Done:** **Column ruler** setting and `ruler` fence word.
- ~~**Printed-line preview**~~ of report lines built from the data definitions, under a ` ```cobol preview ` block, with `cobol-sample` test values. **Done** (design: `docs/superpowers/specs/2026-11-28-layout-preview-design.md`). Still open: copybook (`COPY`) resolution, and option C, running the PROCEDURE DIVISION.
- **Column 72 warning.** Highlight any text that runs past col 72 (silent truncation is a classic bug).
- **Indicator-aware styling.** Grey out `*` comment lines, mark `-` continuation and `D` debug lines.
- **Commands:** strip or renumber sequence numbers; convert tabs to spaces; copy a block without columns 1–6 / 73–80.
- **Embedded languages:** highlight `EXEC SQL … END-EXEC` as SQL and `EXEC CICS` commands inside COBOL.
- **More languages:** REXX, PL/I, HLASM (Assembler), DFSORT control cards, IDCAMS input.

### Mid term (v2) – understanding code
- **PIC clause hover:** show the byte length and type of a field (`PIC S9(7)V99 COMP-3` → 5 bytes, packed decimal).
- **Record layout view** (not built; the layout preview engine already computes offsets and lengths): render a copybook or `01` level as a table with offset, length and type for each field. Very useful when reading dumps or file layouts.
- **Outline panel:** divisions, sections and paragraphs in a side view, with click-to-jump.
- **Copybook linking** (the layout preview also needs `COPY` resolved): `COPY MEMBER` becomes a link to a note or `.cpy` file named `MEMBER` in the vault.
- **JCL linking:** link `PGM=` to the program's note and `DSN=` to a dataset note; list which jobs use a dataset.
- **Snippets/templates:** common job skeletons (IEFBR14 allocate/delete, IDCAMS DEFINE CLUSTER, SORT, IGYWCL compile-and-link).

### Long term (v3+) – a mainframe knowledge base
- **ABEND and return-code lookup:** hover `S0C7`, `S322`, `SB37`, an SQLCODE, or a `CC` value to get a short explanation and usual fixes, from a built-in reference that users can extend.
- **Call / PERFORM graph:** draw a program's `PERFORM` and `CALL` structure, or a job's step flow, onto an Obsidian Canvas.
- **Open `.cbl`, `.cpy`, `.jcl` files directly** in the vault with the same highlighting and guides (`registerExtensions`).
- **Lint-style checks:** Area A/B placement, missing periods at paragraph ends, unknown JCL keywords.
- **Zowe integration (desktop only):** pull a member or job output from a mainframe into a note. Would need Node APIs and credentials, so do it last and as an optional add-on.
- **EBCDIC/hex viewer** for small pasted dumps.

### Goals to measure progress
- v1.0 accepted into the Obsidian Community directory.
- Guides line up exactly in all three views with the five most popular themes.
- No noticeable typing lag in Live Preview with a 5,000-line program.
- Feedback from at least a few mainframe developers (for example r/mainframe or the Open Mainframe Project community) before starting v2.

## 9. Open questions
- Plugin name and id (for example "Mainframe Code" / `mainframe-code`).
- Should guides be on by default, or turned on per block (for example ` ```cobol cols `)?
- Support free-format COBOL (no columns) through a setting or a separate fence name (` ```cobol-free `)?
- One repo for everything, or a core plugin plus optional add-ons later (for example Zowe)?

## 10. Sources
- [Build a plugin – Obsidian Developer Docs](https://docs.obsidian.md/Plugins/Getting+started/Build+a+plugin)
- [obsidian-sample-plugin (template)](https://github.com/obsidianmd/obsidian-sample-plugin)
- [Markdown post processing](https://docs.obsidian.md/Plugins/Editor/Markdown+post+processing)
- [Editor extensions](https://docs.obsidian.md/Plugins/Editor/Editor+extensions) · [View plugins](https://docs.obsidian.md/Plugins/Editor/View+plugins) · [Decorations](https://docs.obsidian.md/Plugins/Editor/Decorations)
- [registerMarkdownCodeBlockProcessor](https://docs.obsidian.md/Reference/TypeScript+API/Plugin/registerMarkdownCodeBlockProcessor)
- [Submit your plugin](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin) · [The future of Obsidian plugins (Community site, automated reviews)](https://obsidian.md/blog/future-of-plugins/)
- [Prism supported languages (includes COBOL)](https://prismjs.com/)
- [@codemirror/legacy-modes (includes mode/cobol)](https://classic.yarnpkg.com/en/package/@codemirror/legacy-modes)
- Reference plugins: [Codeblock Customizer](https://community.obsidian.md/plugins/codeblock-customizer) · [Extended Code Highlight](https://community.obsidian.md/plugins/extended-code-highlight) · [CodeBlock CRBasic](https://community.obsidian.md/plugins/codeblock-crbasic) · [ABAL lang](https://community.obsidian.md/plugins/abal-lang)
- Forum: [Two highlighting engines (Prism vs CodeMirror)](https://forum.obsidian.md/t/cython-syntax-highlighting-not-applied-in-reading-view/80106/2) · [Code blocks in callouts render like Reading view](https://forum.obsidian.md/t/inconsistent-syntax-highlighting-in-code-blocks-in-live-preview/114171)
