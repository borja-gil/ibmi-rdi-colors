'use strict';

const vscode = require('vscode');
const { VirtualSpace } = require('./virtualSpace');
const { registerDdsSymbols } = require('./ddsSymbols');
const { registerRpgOutline } = require('./rpgOutlineView');
const { registerClaudePanel } = require('./claudePanel');
const { registerCodeForIbmi } = require('./codeForIbmi');

// DDS language ids carry a dot (dds.pf...). VS Code 1.149 breaks when an
// extension contributes configurationDefaults for an override key with a dot
// ("[dds.pf]"): it stores the value under "[dds" / "pf]", then fails with
// "Cannot convert undefined or null to object" and leaves the settings of other
// extensions unregistered (Code for IBM i could not save its connections).
// So bracket pair colorization is turned off for DDS here, in the user
// settings, and only when the user has not set it already.
const DDS_LANGUAGES = ['dds.pf', 'dds.lf', 'dds.dspf', 'dds.prtf', 'dds.icff'];

async function turnOffDdsBracketColors() {
  for (const languageId of DDS_LANGUAGES) {
    try {
      const config = vscode.workspace.getConfiguration('editor', { languageId });
      if (config.inspect('language.colorizedBracketPairs')?.globalLanguageValue !== undefined) continue;
      await config.update('language.colorizedBracketPairs', [], vscode.ConfigurationTarget.Global, true);
    } catch (err) {
      console.error(`IBM i RDi Colors: could not turn off bracket pair colors for ${languageId}:`, err);
    }
  }
}

function activate(context) {
  new VirtualSpace().activate(context);
  registerDdsSymbols(context);
  registerRpgOutline(context);
  registerClaudePanel(context);
  registerCodeForIbmi(context);
  turnOffDdsBracketColors();
}

function deactivate() {}

module.exports = { activate, deactivate };
