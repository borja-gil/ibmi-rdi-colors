'use strict';

const { VirtualSpace } = require('./virtualSpace');

function activate(context) {
  new VirtualSpace().activate(context);
}

function deactivate() {}

module.exports = { activate, deactivate };
