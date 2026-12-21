'use strict';

// Adds or takes away the CSS block of claudePanel.js in the style sheets of an
// installed Claude Code extension. No VS Code API here: uninstall.js uses it too.

const fs = require('fs');
const os = require('os');
const path = require('path');

const BEGIN = '/* IBMI-RDI-COLORS:BEGIN */';
const END = '/* IBMI-RDI-COLORS:END */';
// Marker of the first, manual test: taken away too, so there is never a second copy.
const OLD_MARKERS = [['/* RDI-LIGHT-TEST:BEGIN', '/* RDI-LIGHT-TEST:END */']];
const STYLE_SHEETS = ['webview/index.css', 'webview/newLook.css'];

// Editor colors of Light Modern, for the panel only, and only with a light
// theme. Claude Code works out its own colors (--app-*) on <html> from these
// variables, which VS Code sets as an inline style there: hence <html> and !important.
const VARIABLES = {
  '--vscode-editor-background': '#FFFFFF',
  '--vscode-editor-foreground': '#3B3B3B',
  '--vscode-editorWidget-background': '#F8F8F8',
  '--vscode-editorWidget-foreground': '#3B3B3B',
  '--vscode-editorHoverWidget-background': '#F8F8F8',
  '--vscode-editorHoverWidget-foreground': '#3B3B3B',
  '--vscode-editor-selectionBackground': '#ADD6FF',
  '--vscode-editor-lineHighlightBackground': '#F5F5F5'
};

function block() {
  const decl = Object.entries(VARIABLES).map(([k, v]) => `${k}:${v} !important`).join(';');
  return `\n${BEGIN}\n/* IBM i: RDi Colors - light code blocks with the Light Modern RDi themes (setting ibmiRdiColors.claudeCodeLightPanel) */\n` +
    `html:has(>body.vscode-light),html:has(>body.vscode-high-contrast-light){${decl}}\n${END}\n`;
}

/** The style sheet text without our blocks (current and old). */
function strip(text) {
  let s = text;
  for (const [b, e] of [[BEGIN, END], ...OLD_MARKERS]) {
    for (;;) {
      const i = s.indexOf(b);
      if (i < 0) break;
      const j = s.indexOf(e, i);
      const start = s.lastIndexOf('\n', i) >= 0 && s.slice(s.lastIndexOf('\n', i), i).trim() === '' ? s.lastIndexOf('\n', i) : i;
      s = j < 0 ? s.slice(0, start) : s.slice(0, start) + s.slice(j + e.length).replace(/^\r?\n/, '');
    }
  }
  return s;
}

/** Adds (on) or takes away (off) the block in one Claude Code folder. Returns true if a file changed. */
function applyToExtension(extensionPath, on) {
  let changed = false;
  for (const rel of STYLE_SHEETS) {
    const file = path.join(extensionPath, rel);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const base = strip(text);
    // The block starts with a line break, which strip() takes away with it: off, the file is as it was.
    const next = on ? base.replace(/\s+$/, '') + block() : base;
    if (next !== text) {
      fs.writeFileSync(file, next, 'utf8');
      changed = true;
    }
  }
  return changed;
}

/** Takes the block away from every installed Claude Code (on uninstall). */
function removeEverywhere(roots) {
  const list = roots && roots.length ? roots : [path.join(os.homedir(), '.vscode', 'extensions')];
  for (const root of list) {
    let names = [];
    try { names = fs.readdirSync(root); } catch (e) { continue; }
    for (const n of names) {
      if (!n.toLowerCase().startsWith('anthropic.claude-code-')) continue;
      try { applyToExtension(path.join(root, n), false); } catch (e) { /* next one */ }
    }
  }
}

module.exports = { applyToExtension, removeEverywhere, strip };
