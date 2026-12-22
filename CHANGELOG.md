# Changelog

## 1.3.2

- Fixed: with the **Light Modern RDi** themes, the start screen of VS Code (the logo and shortcuts shown when no file is open) and the **Welcome** page had the dark editor background with dark text, and the cards of the Welcome page turned dark under the mouse. They are now light, as in Light Modern. The editor stays dark.

## 1.3.1

- With the **Light Modern RDi** themes, the **pages of Code for IBM i** (Connection Settings, the login form, the job log...) are white, as in Light Modern, so the option names can be read. Before, they were drawn on the dark editor background with dark text. As with the Claude Code panel, the extension adds a few lines of CSS to the installed Code for IBM i, again after each Code for IBM i update, and takes them away with other themes or when it is uninstalled. Setting `ibmiRdiColors.codeForIbmiLightPages` (on by default).

## 1.3.0

- Two new **light** color themes with a dark editor, closer to how RDi looks: the VS Code window (side bar, tabs, panels, status bar) as in Light Modern, and the editor as in one of the dark RDi themes, with the RDi colors. **Light Modern RDi Dimmed** has the editor of Dark Dimmed RDi and **Light Modern RDi Dark** the editor of Dark Modern RDi. The active tab and the breadcrumbs stay light, and hovers, find and suggestions are drawn dark with light text. Views of other extensions that use the editor background (webviews) may need their own fix to read well.
- With these two themes, the **Claude Code panel** gets light code blocks, tool calls and diffs: the extension adds a few lines of CSS to the installed Claude Code extension, again after each Claude Code update, and takes them away with other themes or when it is uninstalled. Setting `ibmiRdiColors.claudeCodeLightPanel` (on by default). The extension now also starts when VS Code starts (`onStartupFinished`) for this.

## 1.2.7

- Free cursor: **Ctrl+Alt+Up / Ctrl+Alt+Down** (add a cursor above or below, to type on several lines at once) now keep the column. Before, a new cursor on a shorter line went to the end of its text, as if the free cursor were off. Shorter lines are filled with blanks up to the column, and each line is cleaned up when it no longer has a cursor and nothing was typed after the blanks (for example after Esc).

## 1.2.6

- Fixed: RDi Outline. Clicking an item while the editor group is locked opened a new, empty-looking group to the right. The view now goes to the line in the editor that already shows the source.

## 1.2.5

- New **RDi Outline** view in the Explorer for RPG sources (RPGLE, SQLRPGLE, RPG III), grouped as the Outline view of RDi: global definitions (files, data structures with subfields, fields, constants, prototypes, indicators with the lines that use them, key lists, parameter lists), main procedure (parameters and subroutines, each with the subroutines it calls) and procedures. Click an item to go to its line; the view selects the subroutine or procedure the cursor is in, and sorts by name (as RDi) or by position. Texts in Spanish when VS Code is in Spanish.

## 1.2.4

- New: record formats for DDS sources (PF, LF, DSPF, PRTF, ICFF). The breadcrumbs above the editor show the record format and field the cursor is in, as they show the subroutine in RPGLE. The Outline view lists the record formats with their fields, keys and join specs (fields with length, type, usage and line/position), `Ctrl+Shift+O` jumps to them, and sticky scroll keeps the record format name at the top while you scroll through it. Constants end the field before them, so the breadcrumbs do not show a field while the cursor is on a constant.

## 1.2.3

- Fixed: RPGLE fixed format. The comment area in positions 81-100 (change marks such as `//comment` after the code) was drawn in the base theme's gray instead of salmon. The language grammar scopes it as `comment.block.line.rpgle.fixed`, which the comment rule did not cover.

## 1.2.2

- Fixed: free cursor. When the cursor was already at the end of a line, a click beyond the end of that same line drew the cursor where you clicked, but what you typed went to the end of the text. VS Code does not report that click to extensions, because the cursor stays at the same place in the document. Now, when the mouse moves over the free columns of the line the cursor is at the end of, the extension puts one blank after the cursor, so the click is seen and the line is filled up to the column clicked. The blank is taken away when you leave the line, like the rest of the padding.
- Free cursor: the lines around the cursor now get the column hints right away, so a click beyond the end of a line near the cursor goes to the right column without first moving the mouse around. When the column under the mouse is not known yet, the cursor is put back at the end of the text, where typing goes, instead of being drawn somewhere else.

## 1.2.1

- Fixed: with 1.2.0 installed, VS Code 1.149 could leave the settings of other extensions unregistered (for example, Code for IBM i failed to save connections with "code-for-ibmi.connections is not a registered configuration"). VS Code breaks on the default settings this extension gave to the DDS languages, whose ids contain a dot (`[dds.pf]`...). Bracket pair colorization is still turned off for DDS, but now the extension writes it to your user settings when a DDS source is opened, and only if you have not set it yourself.

## 1.2.0

- New **free cursor beyond the end of the line**, as in RDi, for DDS, RPGLE/SQLRPGLE, RPG III and CL. Off by default: turn it on and off with the **Free cursor** item in the status bar or the *Toggle Free Cursor Beyond End of Line* command.
  - Click past the end of a line and the cursor goes to the column you clicked. The line is filled with blanks up to there, and they are taken away again when you leave the line without typing after them.
  - The Up and Down arrow keys keep the column when the next line is shorter.
  - New settings `ibmiRdiColors.virtualSpace.maxColumn` (last column you can reach, 100 by default) and `ibmiRdiColors.virtualSpace.languages`.
- Both themes now draw inlay hints without a background (`editorInlayHint.background`), because the free cursor relies on invisible inlay hints.

## 1.1.0

- New **Dark Dimmed RDi** color theme: the RDi color scheme in softer tones on a gray-blue background, based on GitHub's Dark Dimmed palette.
- README: the RPGLE screenshot now shows the file name and the `*inxx` indicators in white.
- The themes are now generated from a single set of rules (`src/rdi-rules.json`) and one palette per theme (`src/variants.json`) with `scripts/build-themes.ps1`. Dark Modern RDi is unchanged.

## 1.0.1

- RPGLE fixed format: the file name in F specifications (positions 7-16) is now white, as in RDi, instead of cyan.
- RPGLE: indicators (`*in50`, `*inlr`, `*inkc`, `*in(50)`...) are now white, as in RDi, instead of the special values color.

## 1.0.0

- First public release.
- **Dark Modern RDi** color theme.
- Column-aware coloring rules for DDS (PF, LF, DSPF, PRTF), RPGLE/SQLRPGLE (free and fixed format), RPG III and CL.
- Bracket pair colorization turned off for DDS, RPG, RPGLE and CL.
