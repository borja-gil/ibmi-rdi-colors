'use strict';

// Claude Code panel with the light RDi themes.
//
// Light Modern RDi Dark / Dimmed are light themes with a dark editor. VS Code
// has a single editor background, and the Claude Code panel draws code blocks,
// tool calls and diffs on it, with the dark text of a light theme: they cannot
// be read. VS Code offers no way to give a webview other colors, so, while one
// of those themes is active, a few lines of CSS are added at the end of the
// panel's style sheets in the installed Claude Code extension. In the panel
// only, they give the editor colors of Light Modern. They are added again after
// each Claude Code update and taken away when another theme is chosen, when
// the setting is turned off, or when this extension is uninstalled
// (uninstall.js). The panel reads its style sheets when it opens, so a change
// shows after reloading the window.

const vscode = require('vscode');
const css = require('./claudePanelCss');

const CLAUDE_CODE_ID = 'anthropic.claude-code';
const SETTING = 'ibmiRdiColors.claudeCodeLightPanel';
const LIGHT_RDI_THEMES = ['Light Modern RDi Dark', 'Light Modern RDi Dimmed'];

function wanted() {
  const theme = vscode.workspace.getConfiguration('workbench').get('colorTheme');
  return LIGHT_RDI_THEMES.includes(theme) && vscode.workspace.getConfiguration().get(SETTING, true);
}

let lastAsked = null;

async function update() {
  const ext = vscode.extensions.getExtension(CLAUDE_CODE_ID);
  if (!ext) return;
  const on = wanted();
  let changed = false;
  try {
    changed = css.applyToExtension(ext.extensionPath, on);
  } catch (err) {
    console.error('IBM i RDi Colors: could not update the Claude Code panel styles:', err);
    return;
  }
  // Only worth a reload when the fix was just added (taken away, the panel is
  // fine as it is until the next reload).
  if (!changed || !on || lastAsked === ext.extensionPath) return;
  lastAsked = ext.extensionPath;
  const reload = 'Reload Window';
  const answer = await vscode.window.showInformationMessage(
    'IBM i RDi Colors: the Claude Code panel will use light code blocks with this theme after reloading the window.',
    reload);
  if (answer === reload) vscode.commands.executeCommand('workbench.action.reloadWindow');
}

function registerClaudePanel(context) {
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('workbench.colorTheme') || e.affectsConfiguration(SETTING)) update();
    }),
    // Claude Code installed or updated (a new version is a new folder).
    vscode.extensions.onDidChange(() => update())
  );
  update();
}

module.exports = { registerClaudePanel };
