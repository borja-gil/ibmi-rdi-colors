'use strict';

// Run by VS Code ("vscode:uninstall") once this extension is uninstalled: takes
// away the CSS added to the Claude Code panel (see claudePanel.js) and to the
// Code for IBM i pages (see codeForIbmi.js).
require('./claudePanelCss').removeEverywhere();
require('./codeForIbmiCss').removeEverywhere();
