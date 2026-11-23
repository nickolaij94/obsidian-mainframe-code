# Source mode – JCL sample

Obsidian API 1.15.1 · generated 2026-11-23T14:05:01.200Z

## Prism

- `cobol`: registered
- `jcl`: not registered
- `cbl`: not registered
- `cob`: not registered

403 Prism language keys in total.

## Syntax tree (HyperMD node names per line)

| Line | Nodes | Text |
|---|---|---|
| 1 | `HyperMD-header_HyperMD-header-1` `formatting_formatting-header_formatting-header-1_header_header-1` `header_header-1` | `# JCL sample` |
| 2 |  | `` |
| 3 | `HyperMD-codeblock_HyperMD-codeblock-begin_HyperMD-codeblock-begin-bg_HyperMD-codeblock-bg` `formatting_formatting-code-block_hmd-codeblock` | `ˋˋˋjcl` |
| 4 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//MYJOB    JOB (ACCT),'ALLOCATE',CLASS=A,MSGCLASS=X,NOTIFY=&SYSUID` |
| 5 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//*  ALLOCATE A NEW DATASET WITH IEFBR14` |
| 6 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//STEP01   EXEC PGM=IEFBR14` |
| 7 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//NEWDS    DD DSN=USER.TEST.DATA,DISP=(NEW,CATLG,DELETE),` |
| 8 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//            SPACE=(TRK,(1,1)),UNIT=SYSDA,` |
| 9 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//            DCB=(RECFM=FB,LRECL=80,BLKSIZE=0)` |
| 10 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//STEP02   EXEC PGM=IDCAMS` |
| 11 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//SYSPRINT DD SYSOUT=*` |
| 12 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `//SYSIN    DD *` |
| 13 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `  LISTCAT ENTRIES(USER.TEST.DATA) ALL` |
| 14 | `HyperMD-codeblock_HyperMD-codeblock-bg` `hmd-codeblock` | `/*` |
| 15 | `HyperMD-codeblock_HyperMD-codeblock-bg_HyperMD-codeblock-end_HyperMD-codeblock-end-bg` `formatting_formatting-code-block_hmd-codeblock` | `ˋˋˋ` |
| 16 |  | `` |

## Editor DOM (visible lines)

| Line classes | Token span classes | Text |
|---|---|---|
| `cm-line cm-active HyperMD-header HyperMD-header-1` | `cm-formatting cm-formatting-header cm-formatting-header-1 cm-header cm-header-1`×1, `cm-header cm-header-1`×1 | `# JCL sample` |
| `cm-line` | (none) | `` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-begin HyperMD-codeblock-begin-bg HyperMD-codeblock-bg` | `cm-formatting cm-formatting-code-block cm-hmd-codeblock`×1 | `ˋˋˋjcl` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//MYJOB    JOB (ACCT),'ALLOCATE',CLASS=A,MSGCLASS=X,NOTIFY=&SYSUID` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//*  ALLOCATE A NEW DATASET WITH IEFBR14` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//STEP01   EXEC PGM=IEFBR14` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//NEWDS    DD DSN=USER.TEST.DATA,DISP=(NEW,CATLG,DELETE),` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//            SPACE=(TRK,(1,1)),UNIT=SYSDA,` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//            DCB=(RECFM=FB,LRECL=80,BLKSIZE=0)` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//STEP02   EXEC PGM=IDCAMS` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//SYSPRINT DD SYSOUT=*` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `//SYSIN    DD *` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1, `cm-indent-spacing`×1 | `  LISTCAT ENTRIES(USER.TEST.DATA) ALL` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg` | `cm-hmd-codeblock`×1 | `/*` |
| `cm-line HyperMD-codeblock HyperMD-codeblock-bg HyperMD-codeblock-end HyperMD-codeblock-end-bg` | `cm-formatting cm-formatting-code-block cm-hmd-codeblock`×1 | `ˋˋˋ` |
| `cm-line` | (none) | `` |

## Rendered widgets inside the editor (callouts, etc.)

No `pre > code` elements found.
