# Phase 0 – Findings

Recorded 2026-11-23 in the dev vault, Obsidian API 1.15.1, default theme.
Raw output from the spike command is in [phase0-reports/](phase0-reports/).

## Summary

| | Reading view | Live Preview | Source mode |
|---|---|---|---|
| **COBOL highlighted?** | Yes (Prism) | **Yes** (CodeMirror) | **Yes** (CodeMirror) |
| **JCL highlighted?** | No | No | No |
| **Column guides?** | No | No | No |

**Surprise:** the plan (§3.2) expected COBOL to be uncoloured in Live Preview/Source. It isn't: Obsidian's editor already ships a COBOL mode. This makes Phase 2 smaller in the editor, but the two engines tokenise COBOL differently (see below).

## Reading view (Prism)

- `Prism.languages.cobol` is registered; `jcl`, `cbl`, `cob` are not. 403 Prism language keys in total.
- Markup: `<pre class="language-cobol"><code class="language-cobol is-loaded">`. Same for ` ```jcl `, which gets the classes but no tokens.
- COBOL token classes: `token keyword`, `token level number`, `token number`, `token string`, `token punctuation`, `token operator`, `token class-name`.
- Prism's COBOL grammar knows nothing about columns: sequence numbers (1–6), the indicator (7) and the ID area (73–80) are not marked as separate areas.
- **Layout facts for the guides:**
  - `pre` has `padding-left: 16px`, `code` has `0px`. Guides must be drawn on `code` (or offset by 16px on `pre`).
  - `white-space: pre-wrap`. **Long lines wrap**, which breaks the column model. We must force `white-space: pre` + horizontal scroll on our blocks.
  - `tab-size: 4`.
  - The computed font stack starts with two font names that were reported as `"??"` (probably non-ASCII names from the theme's font variable), then `ui-monospace … monospace`. Monospace in practice, but worth checking with other themes.

## Live Preview / Source mode (CodeMirror 6)

### Finding code blocks in the syntax tree

Node names are underscore-joined class lists. For a fenced block:

| Line | Node names |
|---|---|
| Opening fence ` ```cobol ` | `HyperMD-codeblock_HyperMD-codeblock-begin_HyperMD-codeblock-begin-bg_HyperMD-codeblock-bg` and `formatting_formatting-code-block_hmd-codeblock` |
| Code line | `HyperMD-codeblock_HyperMD-codeblock-bg` plus token nodes (`hmd-codeblock`, `hmd-codeblock_keyword`, …) |
| Closing fence | `HyperMD-codeblock_HyperMD-codeblock-bg_HyperMD-codeblock-end_HyperMD-codeblock-end-bg` |

- **The language is not a node.** Read it from the opening-fence line's text (after the backticks/tildes).
- Detection rule: a node whose name contains `HyperMD-codeblock-begin` opens a block, `HyperMD-codeblock-end` closes it; lines in between are code lines.
- Match on `includes('HyperMD-codeblock-begin')` etc., not exact names: the joined order could change between Obsidian versions.

### DOM

- Each code line is `div.cm-line.HyperMD-codeblock.HyperMD-codeblock-bg`. Fence lines add `-begin`/`-end` classes. This is where `Decoration.line({ class })` for the guides goes.
- In Live Preview (cursor outside the block) the opening fence is drawn as a `span.code-block-flair` language label ("Cobol", "jcl") and the closing fence is empty. In Source mode the fences are shown as text.
- An unknown language (`jcl`) gives one plain `span.cm-hmd-codeblock` per line, no tokens.
- Leading spaces can get a `cm-indent-spacing` span (seen on the indented `LISTCAT` line). Guide CSS must not be thrown off by it; it is still monospace text, so it should be fine.

### Editor COBOL tokens (Obsidian's built-in mode)

| Text | Editor class | Prism class |
|---|---|---|
| Sequence number `000100` (cols 1–6) | `cm-def` | `token level number` / `token number` (inconsistent) |
| Comment line (`*` in col 7) | `cm-comment` (the whole line after the sequence area) | – (not seen as a separate token) |
| Keywords (`DIVISION`, `PIC`, `VALUE`…) | `cm-keyword` | `token keyword` |
| Strings | `cm-string` | `token string` |
| Numbers / level numbers | `cm-number` | `token level number` / `token number` |
| ID area `HELLO` (cols 73–80) | `cm-header` | `token class-name`? (only 2 seen; unclear) |
| User words, e.g. `WS-NAME`, `MAIN-PARA` | `cm-link` | – |

The editor mode is column-aware (sequence and ID areas get their own classes); Prism is not. A shared look will mean:
- extending Prism's COBOL grammar so the areas get their own tokens, and
- one CSS token map that styles `.cm-def`/`.cm-header` inside COBOL lines and the new Prism area tokens the same way.

## Callouts

- **Live Preview:** a callout is a rendered widget. The code inside is a normal Prism block (`pre.language-cobol`, inside `.callout`) — so the Reading view code path handles it, as long as the post-processor also runs for callouts (it does; it's the same renderer).
- **Source mode:** callout code blocks are *not* code blocks in the syntax tree. They are `HyperMD-quote` lines with `inline-code` tokens, and get no highlighting. Accept this for v1 (it's raw markdown) unless it's easy later.

## Consequences for the plan

1. **Phase 1 (guides):**
   - Reading view: post-processor adds a class to `code.language-cobol` / `language-jcl`; CSS draws guides at `Nch` on `code` (padding 0), forces `white-space: pre` and `overflow-x: auto`.
   - Editor: ViewPlugin finds blocks via the begin/end node rule above, reads the language from the fence text, and adds a line class (e.g. `mfc-cobol`) to the code lines. Same CSS, but the line has its own left padding, so the guide offset must be measured, not assumed.
2. **Phase 2 (COBOL highlighting):** the editor part is mostly done by Obsidian. Work is: extend Prism's COBOL grammar with area tokens, and write one CSS map so both views use the same colours. No need for `@codemirror/legacy-modes` unless the built-in mode turns out to be limiting.
3. **Phase 3 (JCL):** confirmed nothing exists in either engine. Unchanged.

## Not yet checked

- AnuPpuccin and other themes (font stack, padding, line numbers).
- Dark vs light mode.
- Mobile.
- Plugins that change code blocks (Code Styler, Codeblock Customizer).
- Performance on long programs.
