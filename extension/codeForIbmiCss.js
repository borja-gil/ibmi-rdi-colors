'use strict';

// Adds or takes away a CSS block in the pages (webviews) of an installed Code
// for IBM i: Connection Settings, the login form, the job log... No VS Code API
// here: uninstall.js uses it too.
//
// Those pages draw on the editor background (dark with the Light Modern RDi
// themes) with the window text color (dark): the option names cannot be read.
// The block gives them the white background of Light Modern, only with those
// themes: VS Code puts the theme of the window on <body data-vscode-theme-id>.
//
// Code for IBM i builds each page's HTML in dist/extension.js, in template
// literals that open with `<style>` followed by its shared CSS (`${xx}`, a
// minified name). The block goes right after that shared CSS.

const fs = require('fs');
const os = require('os');
const path = require('path');

const FILE = path.join('dist', 'extension.js');
const BEGIN = '/* IBMI-RDI-COLORS:BEGIN */';
const END = '/* IBMI-RDI-COLORS:END */';
// `<style>`, line break (written as \n in the bundle) and spaces, then `${name}`.
const ANCHOR = /(<style>(?:\\n)?\s*\$\{[\w$]+\})/g;

const SCOPE = 'body[data-vscode-theme-id^="Light Modern RDi"]';
// Editor colors of Light Modern. The rest (inputs, buttons, text) already
// comes from the light window of the theme.
const VARIABLES = {
  '--vscode-editor-background': '#FFFFFF',
  '--vscode-editor-foreground': '#3B3B3B',
  '--vscode-editorWidget-background': '#F8F8F8',
  '--vscode-editorWidget-foreground': '#3B3B3B',
  '--vscode-editor-selectionBackground': '#ADD6FF',
  '--vscode-editor-lineHighlightBackground': '#F5F5F5'
};

// One line, without backquotes or `${`: it goes inside a template literal.
function block() {
  const decl = Object.entries(VARIABLES).map(([k, v]) => `${k}:${v} !important`).join(';');
  return ` ${BEGIN} ${SCOPE}{${decl};background-color:#FFFFFF !important;color:#3B3B3B !important} ${END}`;
}

/** The bundle text without our blocks. */
function strip(text) {
  let s = text;
  for (;;) {
    const i = s.indexOf(BEGIN);
    if (i < 0) return s;
    const j = s.indexOf(END, i);
    if (j < 0) return s;
    // The block starts with a blank: take it away too.
    const start = s[i - 1] === ' ' ? i - 1 : i;
    s = s.slice(0, start) + s.slice(j + END.length);
  }
}

/**
 * Adds (on) or takes away (off) the block in one Code for IBM i folder.
 * Returns true if the file changed. If the bundle has no page to patch (a new
 * Code for IBM i that builds them differently), does nothing.
 */
function applyToExtension(extensionPath, on) {
  const file = path.join(extensionPath, FILE);
  if (!fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, 'utf8');
  const base = strip(text);
  const next = on ? base.replace(ANCHOR, `$1${block()}`) : base;
  if (next === text) return false;
  fs.writeFileSync(file, next, 'utf8');
  return true;
}

/** Number of pages the block would go into (for tests). */
function anchors(text) {
  return (strip(text).match(ANCHOR) || []).length;
}

/** Takes the block away from every installed Code for IBM i (on uninstall). */
function removeEverywhere(roots) {
  const list = roots && roots.length ? roots : [path.join(os.homedir(), '.vscode', 'extensions')];
  for (const root of list) {
    let names = [];
    try { names = fs.readdirSync(root); } catch (e) { continue; }
    for (const n of names) {
      if (!n.toLowerCase().startsWith('halcyontechltd.code-for-ibmi-')) continue;
      try { applyToExtension(path.join(root, n), false); } catch (e) { /* next one */ }
    }
  }
}

module.exports = { applyToExtension, removeEverywhere, strip, anchors };
