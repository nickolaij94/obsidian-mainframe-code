---
title: Layout preview - design
type: spec
status: approved
created: 2026-11-28
---

# Layout preview - design

## Intent

Mainframe developers check report output by compiling the program, submitting JCL and opening the spool, just to see whether a heading lines up over its column or an edited amount prints the way they expect. This feature shows **printed report lines** (headings, detail lines, totals) under a ` ```cobol ` block in the note, built from the program's own data definitions, and updates it as the user types. It is a **layout preview, not an execution**: nothing is compiled or run.

Success: a user writes or pastes a report program, adds `preview` to the fence, and sees every print line at its true width with column positions, without leaving Obsidian, on desktop and mobile.

## Goals

- **A. Generated samples (v1).** With no extra input, every field in a print line gets a value that fills its picture, so the user sees the widest form of each line and how signs and zero suppression look.
- **B. User test values (v1).** An optional ` ```cobol-sample ` block gives real values per output line. Fields not named fall back to generated samples.
- Works in **Reading view, Live Preview and Source mode**, like the rest of the plugin, and on mobile.
- Updates live while typing, without slowing typing.
- Visible warnings instead of silent wrong output (value too long, digits lost, unsupported clause).

## Non-goals (v1)

- Running the PROCEDURE DIVISION (MOVE/COMPUTE/PERFORM). This is the eventual **option C**; v1 must not block it (see Constraints).
- Resolving `COPY` members from other notes or `.cpy` files. v1 reads only the block itself. Planned later: print lines defined partly in the program and partly in copybooks.
- `DECIMAL-POINT IS COMMA`, `CURRENCY SIGN` other than `$`, Report Writer (`RD`, `TYPE IS`), national/DBCS pictures (`N`, `G`), floating-point usage.
- JCL preview of any kind.

## Anti-goals

- Output that looks right but differs from what Enterprise COBOL would print, with no warning. A wrong preview is worse than none: when unsure, warn.
- Cluttering notes for users who never asked for it. The preview is opt-in per block; existing notes look exactly as before.
- Breaking the plugin's rules: no network, no Node/Electron APIs, no HTML built from strings, settings stay validated.

## Constraints

- AGENTS.md rules apply in full (mobile-safe, no network, DOM helpers only, clean unload, performance).
- **The engine is pure TypeScript with no `obsidian` or CodeMirror imports**, so it can be unit tested and later reused by an interpreter (option C) as its data model: parsed data items with offsets, lengths, pictures and a `format(value)` per field.
- **Finding source text is separate from parsing it**, so copybook resolution can later feed extra text into the same parser.
- Editing rules follow **IBM Enterprise COBOL for z/OS** (the user's target), not GnuCOBOL or Micro Focus.

## Approaches considered

1. **Inline panel under the block (chosen).** Fence flag turns it on; a panel follows the closing fence in every view. Most work (two engines), but the only option that is live in all three views and lives in the note.
2. **`cobol-sample` code block processor draws the preview.** Cheap, but no Source mode, and Obsidian only re-renders a code block processor when *its own* text changes, so edits to the COBOL block would not update it. Also forces a sample block even for generated values.
3. **Side pane following the cursor.** Easy to keep live and clutter-free, but nothing in Reading view, not part of the note, awkward on mobile.

The user picked 1.

## Decisions made with the user

- Printed report lines are the first view (not an offset/length table; that remains in PLAN.md §8 and can reuse the engine).
- A first, B next, both available; C is the long-term goal.
- Definitions come from the same block for now; copybooks later, optionally mixed with in-program definitions.
- Inline panel under the block.

## Design

### Turning it on

- Add the word `preview` after the language on the opening fence: ` ```cobol preview ` (also `cobol-free` and any COBOL alias from settings). Without it nothing changes.
- *Builder's call made in this doc:* `preview=NAME1,NAME2` restricts the preview to those `01` records, and also forces records the default rule would skip.
- The fence line is the source of truth in both engines. Reading view does not keep extra fence words in the DOM (only `language-cobol`), so the Reading view hook reads the fence line from `ctx.getSectionInfo(el)` (its `text` is the whole note, `lineStart` the fence line).

### Which records are previewed (my call)

Without a `preview=` list, an `01` level in the WORKING-STORAGE or FILE SECTION is previewed when it **looks like a print line**: it contains at least one numeric-edited picture or at least one `FILLER` with a `VALUE`, and all its elementary items are USAGE DISPLAY. Other records are skipped, and the panel footer says how many (for example "3 records skipped: not print lines"). Named records (`preview=`) are always shown; non-DISPLAY fields in them render as `#` filler of their byte length with a warning.

### What the panel shows (sketch)

```
HEADING-1 · 133 bytes
----+----1----+----2----+----3----+----4
 CUSTOMER NAME        BALANCE
DETAIL-LINE · 133 bytes
----+----1----+----2----+----3----+----4
 XXXXXXXXXXXXXXXXXXXX $9,999,999.99
 XXXXXXXXXXXXXXXXXXXX         $1.00
 XXXXXXXXXXXXXXXXXXXX $9,999,999.99-
⚠ DETAIL-LINE: CUST-BAL value 12345678.9 loses high-order digits (PIC $$,$$$,$$9.99-)
```

- One section per record, in source order, labelled with the record name and length in bytes.
- An ISPF-style column ruler (`----+----1----+----2…`) as wide as the longest record. Users know it from `COLS`.
- Trailing spaces are significant: render them (subtle dot or background) so the record length is visible. Exact styling is the builder's.
- Wide records (132/133 bytes) scroll sideways **inside the panel**; the panel does not use shrink to fit (my call: preview lines are not edited, and 133 columns shrunk to a phone width would be unreadable).
- Warnings listed at the bottom, each naming the record and field.
- Same theme variables (`--code-*`) and code font as the block.

### Generated samples (A)

Per elementary field (my calls, all visible and easy to change):
- `X`/`A` (alphanumeric/alphabetic): filled with `X` (`A` for alphabetic) to full length. With `VALUE`, the value.
- `9` unedited display numeric: all `9`s.
- Numeric-edited: up to three rows per record: **largest value** (all digit positions 9), **small value** (1 in the units position, shows zero suppression and floating symbols), **negative largest** (only if the picture can show a sign: `-`, `+`, `CR`, `DB`). A record shows as many rows as its most-varied field needs; fields with fewer variants repeat their last one.
- `FILLER` with `VALUE`, and any item with `VALUE` (literals, `SPACES`, `ZEROS`, `ALL 'x'`, `QUOTES`): printed as defined. `HIGH-VALUES`/`LOW-VALUES` render as a visible placeholder character with a warning.
- `BLANK WHEN ZERO` and `JUSTIFIED RIGHT` honoured.
- Group items with `VALUE` set the whole group.

### User test values (B)

A ` ```cobol-sample ` block supplies values when it is the **next fenced code block** after a ` ```cobol preview ` block (prose between them is fine; any other code block in between breaks the pairing). Only that first sample block counts; a second consecutive one gets a warning in the panel. (My calls.)

```cobol-sample
HEADING-1
DETAIL-LINE: CUST-NAME = ACME SUPPLY CO, CUST-BAL = -1234.5
DETAIL-LINE: CUST-NAME = ZENITH LTD,     CUST-BAL = 98.76
TOTAL-LINE:  TOT-BAL = -1135.74
```

- One row per output line, **in output order**. When a sample block exists, the panel follows its order and shows only the records it names. This makes it a mock of the actual report.
- **Each sample row produces exactly one line.** Fields the row doesn't name use their `VALUE`, otherwise the **largest** generated value (alphanumeric: `X` fill). A bare record name (`HEADING-1`) is a row with no fields named. (My call.)
- When a sample block is present it decides which records show; a `preview=` list on the fence is ignored then (it only filters the generated-only view), and the panel notes that. (My call.)
- `FIELD = value`, comma separated. Values are taken literally up to the next `,` (trimmed); `"…"` quotes allow commas and leading/trailing spaces.
- Numeric values are plain decimals (`-1234.5`); they are moved into the field following COBOL MOVE rules (alignment on the decimal point, high-order and low-order truncation), and any truncation produces a warning.
- Unknown record or field names, and syntax errors, produce warnings; the rest of the block still renders.
- Fields inside `OCCURS` are addressed as `NAME(n)`.
- The sample block itself renders as an ordinary code block (no highlighting needed).

### Engine (pure, unit tested)

Suggested modules under `src/preview/` (names are the builder's):

1. **Source extraction.** From block text, produce the DATA DIVISION text: fixed format uses columns 8–72, skips comment/debug lines (`*`, `/`, `D` in column 7), joins continued literals (`-` in column 7); free format uses whole lines and `*>` comments. Keep a map back to source line numbers for warnings. This is the seam where copybook text will later be spliced in.
2. **Data item parser.** Entries end at a period. Levels 01–49, 77; `PIC`/`PICTURE`, `USAGE`/`COMP*`/`BINARY`/`PACKED-DECIMAL`/`DISPLAY`, `VALUE`/`VALUES`, `OCCURS n` (and `OCCURS m TO n DEPENDING ON` using `n` with a warning), `REDEFINES` (skipped for layout, the original is shown), `BLANK WHEN ZERO`, `JUST`/`JUSTIFIED`, `SIGN … SEPARATE`. Ignore 66 and 88. Unknown clauses: warning, keep going. `COPY` statements: warning "COPY not expanded".
3. **Picture model.** Parse a picture string (with `(n)` repetition) into a sequence of symbols; compute display length, digit counts left/right of `V`, sign capability; `format(value)` implements Enterprise COBOL numeric editing: `Z`, `*`, `B`, `0`, `/`, `,`, `.`, `V`, `P`, `S`, `+`, `-`, `CR`, `DB`, `$`, floating insertion (`$$$`, `+++`, `---`) and zero suppression rules.
4. **Layout.** Data tree → per record: elementary fields with offset and length, OCCURS expanded.
5. **Samples.** Generated values (A) and the `cobol-sample` parser (B).
6. **Preview model.** Records + sample rows → list of `{ label, lines: string[], warnings }`. This is what the views render.

### View integration

- **Reading view:** extend the existing post-processor (`src/guides/reading.ts`): for a COBOL block whose fence line has `preview`, build the model from the block text and the note text (for a following `cobol-sample`), and insert the panel after the `pre`. If `getSectionInfo` returns null (for example inside some embeds), show no preview; that is acceptable for v1.
  - **Sample-only edits.** Reading view re-renders only changed sections, so editing just the `cobol-sample` block would not re-run the hook for the COBOL block and its panel would go stale. Each Reading view panel therefore listens to `metadataCache.on('changed')` for its own note and rebuilds from the new note text it receives, finding its block again by its code text. This also covers a sample block being added, edited or deleted. A stale panel is not acceptable (anti-goal). (My call.)
- **Callouts, blockquotes and list items are out of scope for v1.** A ` ```cobol preview ` fence whose line starts with `>` or sits in a list item gets no panel in either engine (the CodeMirror field must skip fences inside callouts, which Obsidian renders through the Reading view path even in Live Preview, so there is never a second or misplaced panel). The block still highlights as today. Mention this in the README. (My call.)
- **Live Preview and Source mode:** a CodeMirror **StateField** providing a block widget (`Decoration.widget({ block: true, side: 1 })`) after each closing fence of a preview block. Block decorations cannot come from the existing ViewPlugin. Recompute only for blocks whose text changed (cache by block text, including the sample block's text); widget `eq` compares the model so unchanged panels are not redrawn.
- Rendering builds DOM with `createDiv`/`createSpan({ text })` only.
- Unload removes everything via the existing `register*` patterns.

### Performance

The engine runs per block on change. Target: under a few milliseconds for a typical 500-line program. Blocks larger than a limit (builder's pick, for example 5,000 lines) show a "too large to preview" notice instead.

## Column ruler (added 2026-11-28)

An optional ISPF `COLS`-style ruler line (`----+----1----+----2…`) above fixed-format code blocks, from PLAN.md §8. The user asked for it to be added to this work.

- **Setting:** **Column ruler** toggle in the **Column guides** group, off by default, for ` ```cobol ` and ` ```jcl ` blocks (not `cobol-free`, which has no columns).
- **Per block:** the fence word `ruler` (` ```jcl ruler `, ` ```cobol preview ruler `) shows it on that block when the setting is off. (My call; no per-block "off" word in v1.)
- **Look:** 80 columns wide, in the code font at the block's (possibly shrunk) size, so its marks line up with the guides and the code; muted colour; not part of the code, so copying the block doesn't copy it.
- **Where:** Reading view (including callouts when the setting is on; the fence word only works on unindented top-level fences, as with `preview`), Live Preview and Source mode.
- Shares `makeRuler` with the layout preview panel.

## Left to the builder

- Module and function names, test runner choice (the repo has none yet; pick one that works on Node 20–24 in CI), exact CSS.
- How trailing spaces and placeholders are drawn.
- Caching details and the size limit.
- Whether to add a settings toggle later; v1 needs no new setting.

## Calls I made (for the user to check)

- `preview` fence word, plus `preview=NAME,…` to choose records.
- The "looks like a print line" rule for which records show by default.
- Up to three generated rows per record (largest, small, negative).
- Sample block order defines output order and which records show; one sample row = one line, unnamed fields use the largest value; `preview=` ignored when a sample block exists.
- A sample block pairs only with the preview block right before it (no other code block between); extra sample blocks warn.
- Reading view refreshes the owning panel when only the sample block changes.
- No preview for blocks inside callouts, blockquotes or lists in v1: only unindented fences at the start of a line get a panel.
- Panel scrolls sideways instead of shrinking; ISPF-style ruler.
