'use strict';

// Light pages of Code for IBM i (Connection Settings, login, job log...) with
// the Light Modern RDi themes. The CSS and how it goes into Code for IBM i are
// in codeForIbmiCss.js; here, when to add it or take it away.

const vscode = require('vscode');
const css = require('./codeForIbmiCss');

const CODE_FOR_IBMI_ID = 'halcyontechltd.code-for-ibmi';
const SETTING = 'ibmiRdiColors.codeForIbmiLightPages';
const LIGHT_RDI_THEMES = ['Light Modern RDi Dark', 'Light Modern RDi Dimmed'];

function wanted() {
  const theme = vscode.workspace.getConfiguration('workbench').get('colorTheme');
  return LIGHT_RDI_THEMES.includes(theme) && vscode.workspace.getConfiguration().get(SETTING, true);
}

let lastAsked = null;

async function update() {
  const ext = vscode.extensions.getExtension(CODE_FOR_IBMI_ID);
  if (!ext) return;
  const on = wanted();
  let changed = false;
  try {
    changed = css.applyToExtension(ext.extensionPath, on);
  } catch (err) {
    console.error('IBM i RDi Colors: could not update the Code for IBM i page styles:', err);
    return;
  }
  // Only worth a reload when the fix was just added (taken away, the CSS only
  // acts with the light themes anyway).
  if (!changed || !on || lastAsked === ext.extensionPath) return;
  lastAsked = ext.extensionPath;
  const reload = 'Reload Window';
  const answer = await vscode.window.showInformationMessage(
    'IBM i RDi Colors: the Code for IBM i pages (Connection Settings, login...) will be light with this theme after reloading the window.',
    reload);
  if (answer === reload) vscode.commands.executeCommand('workbench.action.reloadWindow');
}

function registerCodeForIbmi(context) {
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('workbench.colorTheme') || e.affectsConfiguration(SETTING)) update();
    }),
    // Code for IBM i installed or updated (a new version is a new folder).
    vscode.extensions.onDidChange(() => update())
  );
  update();
}

module.exports = { registerCodeForIbmi };
