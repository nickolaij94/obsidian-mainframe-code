# Source mode – COBOL sample

Obsidian API 1.15.1 · generated 2026-11-23T14:04:06.241Z

## Prism

- `cobol`: registered
- `jcl`: not registered
- `cbl`: not registered
- `cob`: not registered

403 Prism language keys in total.

## Syntax tree (HyperMD node names per line)

| Line | Nodes | Text |
|---|---|---|
| 1 | `HyperMD-header_HyperMD-header-1` `formatting_formatting-header_formatting-header-1_header_header-1` `header_header-1` | `# COBOL sample` |
| 2 |  | `` |
| 3 |  | `Plain fence:` |
| 4 |  | `` |
| 5 | `HyperMD-codeblock_HyperMD-codeblock-begin_HyperMD-codeblock-begin-bg_HyperMD-codeblock-bg` `formatting_formatting-code-block_hmd-codeblock` | `ˋˋˋcobol` |
| 6 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_link` `header_hmd-codeblock` | `000100 IDENTIFICATION DIVISION.                                         HELLO` |
| 7 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_link` `header_hmd-codeblock` | `000200 PROGRAM-ID. HELLO.                                               HELLO` |
| 8 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `comment_hmd-codeblock` | `000300* THIS IS A COMMENT LINE                                          HELLO` |
| 9 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_link` `header_hmd-codeblock` | `000400 DATA DIVISION.                                                   HELLO` |
| 10 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_link` `header_hmd-codeblock` | `000500 WORKING-STORAGE SECTION.                                         HELLO` |
| 11 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_number` `hmd-codeblock_keyword` `hmd-codeblock_link` `header_hmd-codeblock` | `000600 01  WS-COUNT            PIC S9(7)V99 COMP-3 VALUE ZERO.          HELLO` |
| 12 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_number` `hmd-codeblock_keyword` `hmd-codeblock_string` `hmd-codeblock_link` `header_hmd-codeblock` | `000700 01  WS-NAME             PIC X(20)   VALUE 'MAINFRAME'.           HELLO` |
| 13 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_link` `header_hmd-codeblock` | `000800 PROCEDURE DIVISION.                                              HELLO` |
| 14 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_link` `header_hmd-codeblock` | `000900 MAIN-PARA.                                                       HELLO` |
| 15 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_string` `hmd-codeblock_link` `header_hmd-codeblock` | `001000     DISPLAY 'HELLO, ' WS-NAME.                                   HELLO` |
| 16 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_number` `hmd-codeblock_link` `header_hmd-codeblock` | `001100     ADD 1 TO WS-COUNT.                                           HELLO` |
| 17 | `HyperMD-codeblock_HyperMD-codeblock-bg` `def_hmd-codeblock` `hmd-codeblock` `hmd-codeblock_keyword` `hmd-codeblock_link` `header_hmd-codeblock` | `001200     STOP RUN.                                                    HELLO` |
| 18 | `HyperMD-codeblock_HyperMD-codeblock-bg_HyperMD-codeblock-end_HyperMD-codeblock-end-bg` `formatting_formatting-code-block_hmd-codeblock` | `ˋˋˋ` |
| 19 |  | `` |
| 20 |  | `Inside a callout (renders like Reading view even in Live Preview):` |
| 21 |  | `` |
| 22 | `HyperMD-callout_HyperMD-quote_HyperMD-quote-1` `formatting_formatting-quote_formatting-quote-1_hmd-callout_quote_quote-1` | `> [!note]` |
| 23 | `HyperMD-quote_HyperMD-quote-1` `formatting_formatting-quote_formatting-quote-1_quote_quote-1` `inline-code_quote_quote-1` | `> ˋˋˋcobol` |
| 24 | `HyperMD-quote_HyperMD-quote-1` `formatting_formatting-quote_formatting-quote-1_quote_quote-1` `inline-code_quote_quote-1` | `> 000100 PROCEDURE DIVISION.` |
| 25 | `HyperMD-quote_HyperMD-quote-1` `formatting_formatting-quote_formatting-quote-1_quote_quote-1` `inline-code_quote_quote-1` | `> 000200     DISPLAY 'IN A CALLOUT'.` |
| 26 | `HyperMD-quote_HyperMD-quote-1` `formatting_formatting-quote_formatting-quote-1_quote_quote-1` `inline-code_quote_quote-1` | `> ˋˋˋ` |
| 27 |  | `` |

## Editor DOM (visible lines)

| Line classes | Token span classes | Text |
|---|---|---|
| `cm-line HyperMD-header HyperMD-header-1` | `cm-formatting cm-formatting-header cm-formatting-header-1 cm-header cm-header-1`×1, `cm-header cm-header-1`×1 | `# COBOL sample` |
| `cm-line` | (none) | `` |
| `cm-line cm-active` | (none) | `Plain fence:` |
| `cm-line` | (none) | `` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-begin HyperMD-codeblock-begin-bg HyperMD-codeblock-bg` | `cm-formatting cm-formatting-code-block cm-hmd-codeblock`×1 | `ˋˋˋcobol` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×3, `cm-hmd-codeblock cm-keyword`×2, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `000100 IDENTIFICATION DIVISION.                                         HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×3, `cm-hmd-codeblock cm-keyword`×1, `cm-hmd-codeblock cm-link`×2, `cm-header cm-hmd-codeblock`×1 | `000200 PROGRAM-ID. HELLO.                                               HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-comment cm-hmd-codeblock`×1 | `000300* THIS IS A COMMENT LINE                                          HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×3, `cm-hmd-codeblock cm-keyword`×2, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `000400 DATA DIVISION.                                                   HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×3, `cm-hmd-codeblock cm-keyword`×2, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `000500 WORKING-STORAGE SECTION.                                         HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×7, `cm-hmd-codeblock cm-number`×2, `cm-hmd-codeblock cm-keyword`×4, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `000600 01  WS-COUNT            PIC S9(7)V99 COMP-3 VALUE ZERO.          HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×6, `cm-hmd-codeblock cm-number`×2, `cm-hmd-codeblock cm-keyword`×2, `cm-hmd-codeblock cm-string`×1, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `000700 01  WS-NAME             PIC X(20)   VALUE 'MAINFRAME'.           HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×3, `cm-hmd-codeblock cm-keyword`×2, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `000800 PROCEDURE DIVISION.                                              HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×2, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `000900 MAIN-PARA.                                                       HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×4, `cm-hmd-codeblock cm-keyword`×1, `cm-hmd-codeblock cm-string`×1, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `001000     DISPLAY 'HELLO, ' WS-NAME.                                   HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×5, `cm-hmd-codeblock cm-keyword`×2, `cm-hmd-codeblock cm-number`×1, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `001100     ADD 1 TO WS-COUNT.                                           HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-def cm-hmd-codeblock`×1, `cm-hmd-codeblock`×3, `cm-hmd-codeblock cm-keyword`×2, `cm-hmd-codeblock cm-link`×1, `cm-header cm-hmd-codeblock`×1 | `001200     STOP RUN.                                                    HELLO` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg HyperMD-codeblock-end HyperMD-codeblock-end-bg` | `cm-formatting cm-formatting-code-block cm-hmd-codeblock`×1 | `ˋˋˋ` |
| `cm-line` | (none) | `` |
| `cm-line` | (none) | `Inside a callout (renders like Reading view even in Live Preview):` |
| `cm-line` | (none) | `` |
| `cm-line HyperMD-callout HyperMD-quote HyperMD-quote-1` | `cm-formatting cm-formatting-quote cm-formatting-quote-1 cm-hmd-callout cm-quote cm-quote-1`×1 | `> [!note]` |
| `cm-line HyperMD-quote HyperMD-quote-1` | `cm-formatting cm-formatting-quote cm-formatting-quote-1 cm-quote cm-quote-1`×1, `cm-inline-code cm-quote cm-quote-1`×1 | `> ˋˋˋcobol` |
| `cm-line HyperMD-quote HyperMD-quote-1` | `cm-formatting cm-formatting-quote cm-formatting-quote-1 cm-quote cm-quote-1`×1, `cm-inline-code cm-quote cm-quote-1`×1 | `> 000100 PROCEDURE DIVISION.` |
| `cm-line HyperMD-quote HyperMD-quote-1` | `cm-formatting cm-formatting-quote cm-formatting-quote-1 cm-quote cm-quote-1`×1, `cm-inline-code cm-quote cm-quote-1`×1 | `> 000200     DISPLAY 'IN A CALLOUT'.` |
| `cm-line HyperMD-quote HyperMD-quote-1` | `cm-formatting cm-formatting-quote cm-formatting-quote-1 cm-quote cm-quote-1`×1, `cm-inline-code cm-quote cm-quote-1`×1 | `> ˋˋˋ` |
| `cm-line` | (none) | `` |

## Rendered widgets inside the editor (callouts, etc.)

No `pre > code` elements found.
