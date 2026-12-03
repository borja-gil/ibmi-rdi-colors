'use strict';

// Free cursor beyond the end of the line, as in the RDi/SEU editors.
//
// The VS Code API has no mouse coordinates, and a click beyond the end of a
// line leaves the cursor at the end of its text. To learn the column that was
// clicked, the free columns beyond the end of the lines are filled with
// invisible inlay hints (see provideInlayHints). VS Code resolves an inlay hint
// when the mouse moves over it, so resolveInlayHint tells us the column under
// the mouse. When a click then lands at the end of that same line, the line is
// padded with real spaces up to that column and the cursor is put there.
//
// The hints are all at the end of the text, but VS Code lets the cursor be drawn
// after any of them. So when the cursor is already at the end of a line, a
// click beyond it on that same line leaves the cursor where it was in the
// document (only where it is drawn changes), VS Code reports no selection
// change, and what is typed next goes to the end of the text. To avoid that,
// when the mouse moves over the free columns of the line the cursor is at the
// end of, the line gets one blank after the cursor ("armed"): the cursor is no
// longer at the end, so the click moves it and is seen.
//
// The padding is taken away again when the cursor leaves the line and nothing
// was typed after it: if the padding is still the last change, it is undone (so
// a file that was not dirty becomes clean again); otherwise the trailing blanks
// it left are deleted.
//
// It is off by default: the toggle command or the status bar item turn it on.
// The switch is kept in the extension's own storage (globalState), not in the
// settings, so it does not depend on VS Code registering the extension's settings
// (an error in another extension's settings can leave them unregistered). While it is off no inlay hints provider is
// registered, so nothing changes for other extensions.
//
// Diagnostics: Output > "IBM i RDi Colors", with the log level set to Trace
// (Developer: Set Log Level...).

const vscode = require('vscode');

const SECTION = 'ibmiRdiColors.virtualSpace';
const TOGGLE_COMMAND = 'ibmiRdiColors.toggleVirtualSpace';
const ENABLED_KEY = 'virtualSpace.enabled'; // globalState key of the switch
const FILL = ' ';        // no-break space: the hints are invisible
const MAX_DECORATIONS = 1400; // VS Code draws at most 1500 inlay hint decorations per editor
const RECENTER_LINES = 3;     // move the band when the mouse is this many lines from its center
// Same defaults as package.json, for when VS Code has not registered them.
const DEFAULT_LANGUAGES = ['rpgle', 'rpg', 'cl', 'dds.pf', 'dds.lf', 'dds.dspf', 'dds.prtf', 'dds.icff'];

class VirtualSpace {
  constructor() {
    this._onDidChangeInlayHints = new vscode.EventEmitter();
    this.onDidChangeInlayHints = this._onDidChangeInlayHints.event;
    this._config = undefined;     // { enabled, maxColumn, languages: Set }
    this._maxLength = new Map();  // languageId -> editor.inlayHints.maximumLength
    this._hover = undefined;      // { uri, line, column } under the mouse
    this._band = undefined;       // { uri, line } center of the lines with one hint per column
    this._skipLines = undefined;  // { uri, lines } lines left without hints once after an edit
    this._padded = undefined;     // { uri, line, start, version, undos } line we padded
    this._queue = Promise.resolve();
    this._registration = undefined;
    this._log = undefined;
    this._status = undefined;
    this._disposables = [];
    this._state = undefined;      // context.globalState: keeps the switch
  }

  activate(context) {
    this._state = context.globalState;
    this._log = vscode.window.createOutputChannel('IBM i RDi Colors', { log: true });
    this._status = vscode.window.createStatusBarItem('ibmiRdiColors.virtualSpace', vscode.StatusBarAlignment.Right, 100);
    this._status.name = 'IBM i RDi Colors: free cursor';
    this._status.command = TOGGLE_COMMAND;
    this._readConfig();
    this._register();
    this._updateStatus();
    this._disposables.push(
      this._log,
      this._status,
      this._onDidChangeInlayHints,
      vscode.commands.registerCommand(TOGGLE_COMMAND, () => this._toggle()),
      vscode.commands.registerCommand('ibmiRdiColors.cursorUp', () => this._enqueue(() => this._cursorVertical(-1))),
      vscode.commands.registerCommand('ibmiRdiColors.cursorDown', () => this._enqueue(() => this._cursorVertical(1))),
      vscode.workspace.onDidChangeConfiguration(e => this._onConfigChange(e)),
      vscode.window.onDidChangeTextEditorSelection(e => this._enqueue(() => this._onSelection(e))),
      vscode.window.onDidChangeActiveTextEditor(() => {
        this._updateStatus();
        this._enqueue(() => this._leaveOtherEditor());
      }),
      vscode.workspace.onDidOpenTextDocument(() => this._updateStatus()), // a language change reopens the document
      vscode.workspace.onDidChangeTextDocument(e => this._onDidChange(e)),
      vscode.workspace.onWillSaveTextDocument(e => this._onWillSave(e)),
      vscode.workspace.onDidCloseTextDocument(doc => this._forget(doc.uri.toString()))
    );
    context.subscriptions.push(this);
  }

  dispose() {
    if (this._registration) this._registration.dispose();
    this._disposables.forEach(d => d.dispose());
  }

  _trace(...args) {
    if (this._log && this._log.logLevel === vscode.LogLevel.Trace) this._log.trace(...args);
  }

  // --- configuration ------------------------------------------------------

  _readConfig() {
    const c = vscode.workspace.getConfiguration(SECTION);
    const languages = c.get('languages');
    this._config = {
      enabled: this._state.get(ENABLED_KEY, false) === true,
      maxColumn: Math.max(1, Math.min(500, Number(c.get('maxColumn')) || 100)),
      languages: new Set(Array.isArray(languages) ? languages : DEFAULT_LANGUAGES)
    };
    this._maxLength.clear();
  }

  _onConfigChange(e) {
    if (e.affectsConfiguration(SECTION)) {
      this._applyConfig();
    } else if (e.affectsConfiguration('editor.inlayHints.maximumLength')) {
      this._maxLength.clear();
      this._onDidChangeInlayHints.fire();
    }
  }

  // Rereads the settings and the switch and applies what changed.
  _applyConfig() {
    const before = { enabled: this._config.enabled, languages: [...this._config.languages].join() };
    this._readConfig();
    if (this._config.enabled !== before.enabled || [...this._config.languages].join() !== before.languages) {
      this._register();
    }
    if (!this._config.enabled) this._turnedOff();
    this._updateStatus();
    this._onDidChangeInlayHints.fire();
  }

  _applies(document) {
    return this._config.enabled && this._config.languages.has(document.languageId);
  }

  // VS Code stops drawing a line's hints after this many characters (0 = no limit).
  _maxLengthFor(languageId) {
    let value = this._maxLength.get(languageId);
    if (value === undefined) {
      value = Number(vscode.workspace.getConfiguration('editor.inlayHints', { languageId }).get('maximumLength')) || 0;
      this._maxLength.set(languageId, value);
    }
    return value;
  }

  // The provider is only registered while the free cursor is on.
  _register() {
    if (this._registration) this._registration.dispose();
    this._registration = this._config.enabled
      ? vscode.languages.registerInlayHintsProvider([...this._config.languages].map(language => ({ language })), this)
      : undefined;
  }

  // Off: take away the padding we may have left and forget the rest.
  _turnedOff() {
    const padded = this._padded;
    this._hover = this._band = this._skipLines = undefined;
    if (!padded) return;
    const editor = vscode.window.visibleTextEditors.find(ed => ed.document.uri.toString() === padded.uri);
    if (editor) this._enqueue(() => this._padded === padded && this._removePadding(editor));
    else this._padded = undefined;
  }

  // --- switch: command and status bar item ---------------------------------

  async _toggle() {
    const enable = !this._config.enabled;
    await this._state.update(ENABLED_KEY, enable);
    this._applyConfig();
    this._log.info(`free cursor ${enable ? 'on' : 'off'}`);
    if (enable) await this._offerUnlimitedHints();
  }

  // VS Code stops drawing a line's inlay hints after editor.inlayHints.maximumLength
  // characters (43 by default), so without this the cursor only gets that far
  // beyond the end of a line. Offer to lift it, only for the languages used.
  async _offerUnlimitedHints() {
    const limited = [...this._config.languages].filter(languageId => this._maxLengthFor(languageId) > 0);
    if (!limited.length) return;
    const limit = this._maxLengthFor(limited[0]);
    const allow = 'Allow';
    const answer = await vscode.window.showInformationMessage(
      `Free cursor is on. VS Code draws at most ${limit} characters of inlay hints per line, so you can only click up to ${limit} columns beyond the end of a line. ` +
      `Set editor.inlayHints.maximumLength to 0 (no limit) for ${limited.join(', ')} in your user settings?`,
      allow, 'Not now'
    );
    if (answer !== allow) return;
    try {
      for (const languageId of limited) {
        await vscode.workspace.getConfiguration('editor', { languageId })
          .update('inlayHints.maximumLength', 0, vscode.ConfigurationTarget.Global, true);
      }
    } catch (err) {
      vscode.window.showErrorMessage(`IBM i RDi Colors: could not change editor.inlayHints.maximumLength: ${err.message || err}`);
    }
  }

  // Shown only in the languages the free cursor works in.
  _updateStatus() {
    const editor = vscode.window.activeTextEditor;
    const inLanguage = !!editor && this._config.languages.has(editor.document.languageId);
    // The arrow key bindings of package.json only apply while this is true.
    const active = inLanguage && this._config.enabled;
    if (this._contextActive !== active) {
      this._contextActive = active;
      vscode.commands.executeCommand('setContext', 'ibmiRdiColors.freeCursor', active);
    }
    if (!inLanguage) {
      this._status.hide();
      return;
    }
    const on = this._config.enabled;
    this._status.text = on ? '$(check) Free cursor' : '$(circle-slash) Free cursor';
    this._status.tooltip = on
      ? 'Free cursor beyond the end of the line is on: click to turn it off'
      : 'Free cursor beyond the end of the line is off: click to turn it on';
    this._status.show();
  }

  _forget(uri) {
    for (const key of ['_hover', '_band', '_skipLines', '_padded']) {
      if (this[key] && this[key].uri === uri) this[key] = undefined;
    }
  }

  // --- inlay hints ----------------------------------------------------------
  //
  // VS Code draws at most 1500 inlay hint decorations per editor, so a hint per
  // free column on every line is too many. Instead most lines get one wide
  // hint; hovering it tells us the mouse line. The lines around the mouse line,
  // as many as fit in the budget, then get one hint per free column, which
  // tells us the column, and this band follows the mouse up and down.

  provideInlayHints(document, range, token) {
    if (!this._applies(document)) return [];
    const uri = document.uri.toString();
    const { maxColumn } = this._config;
    const maxLength = this._maxLengthFor(document.languageId);

    // Right after an edit VS Code shortens, for a moment, the hints before the
    // cursor on its line, and each one-column hint turns into a visible '…'.
    // So the first hints after an edit leave those lines out; VS Code asks
    // again a moment later and they get their hints back.
    let skip;
    if (this._skipLines && this._skipLines.uri === uri) {
      skip = this._skipLines.lines;
      this._skipLines = undefined;
    }

    const lines = []; // { line, length, width, fine } of the lines that get hints
    const last = Math.min(range.end.line, document.lineCount - 1);
    for (let line = range.start.line; line <= last; line++) {
      if (skip && skip.has(line)) continue;
      const text = document.lineAt(line).text;
      if (text.includes('\t')) continue; // columns would not match the characters
      let width = maxColumn - text.length;
      if (maxLength > 0 && width > maxLength) width = maxLength;
      if (width > 0) lines.push({ line, length: text.length, width, fine: false });
    }
    if (this._band && this._band.uri === uri) this._markBand(lines, this._band.line);

    const hints = [];
    for (const { line, length, width, fine } of lines) {
      if (token.isCancellationRequested) return [];
      const end = new vscode.Position(line, length);
      if (fine) {
        for (let i = 0; i < width; i++) {
          const hint = new vscode.InlayHint(end, FILL);
          // The browser gives the mouse to the hint before the nearest column
          // boundary, so hint i stands for the cursor one column after it.
          hint.virtualSpace = { uri, line, column: length + i + 1 };
          hints.push(hint);
        }
      } else {
        const hint = new vscode.InlayHint(end, FILL.repeat(width));
        hint.virtualSpace = { uri, line };
        hints.push(hint);
      }
    }
    this._trace('hints for lines', range.start.line, '-', last, 'band', this._band && this._band.line, 'count', hints.length);
    return hints;
  }

  // Marks as fine the lines around the center, growing on each side while the
  // decorations still fit in the budget.
  // Moves the lines with one hint per column to around line, if they are not there.
  _centerBand(uri, line) {
    if (this._band && this._band.uri === uri && Math.abs(this._band.line - line) < RECENTER_LINES) return;
    this._band = { uri, line };
    this._onDidChangeInlayHints.fire();
  }

  _markBand(lines, center) {
    let below = lines.findIndex(l => l.line >= center);
    if (below < 0) below = lines.length;
    let above = below - 1;
    let count = lines.length; // one decoration per line to start with
    const take = i => {
      if (i < 0 || i >= lines.length || count + lines[i].width - 1 > MAX_DECORATIONS) return false;
      count += lines[i].width - 1;
      lines[i].fine = true;
      return true;
    };
    let growBelow = true, growAbove = true;
    while (growBelow || growAbove) {
      if (growBelow) growBelow = take(below++);
      if (growAbove) growAbove = take(above--);
    }
  }

  // Called by VS Code while the mouse moves over a hint.
  resolveInlayHint(hint) {
    const vs = hint.virtualSpace;
    if (!vs) return hint;
    if (vs.column !== undefined) {
      this._hover = vs;
    } else if (this._hover && this._hover.uri === vs.uri && this._hover.line === vs.line) {
      this._hover = undefined; // that line has no column hints any more
    }
    const band = this._band && this._band.uri === vs.uri ? this._band.line : undefined;
    const recenter = vs.column === undefined ? band !== vs.line : Math.abs(vs.line - band) >= RECENTER_LINES;
    if (band === undefined || recenter) {
      this._band = { uri: vs.uri, line: vs.line };
      this._onDidChangeInlayHints.fire();
    }
    this._enqueue(() => this._arm(vs.uri, vs.line));
    // VS Code resolves a hint only once and then remembers it, so coming back
    // over a column would go unnoticed. A cancelled resolve is not remembered
    // (and not reported as an error): VS Code asks again on the next move.
    throw new vscode.CancellationError();
  }

  _onDidChange(e) {
    if (!e.contentChanges.length || !this._applies(e.document)) return;
    const editor = vscode.window.visibleTextEditors.find(ed => ed.document === e.document);
    if (!editor) return;
    // The cursor may still be where it was before the change: take both lines.
    const lines = new Set(editor.selections.map(s => s.active.line));
    for (const c of e.contentChanges) {
      lines.add(c.range.start.line + c.text.split('\n').length - 1);
    }
    this._skipLines = { uri: e.document.uri.toString(), lines };
  }

  // --- selection: pad on click, clean up on leaving the line ---------------

  _enqueue(task) {
    this._queue = this._queue.then(task).catch(err => this._log && this._log.error(err));
  }

  async _onSelection(e) {
    const editor = e.textEditor;
    const document = editor.document;
    const uri = document.uri.toString();
    const selection = editor.selection;
    const active = selection.active;
    const single = editor.selections.length === 1;

    if (this._padded && this._padded.uri === uri && (!single || active.line !== this._padded.line)) {
      await this._removePadding(editor);
    }

    // Keep the lines around the cursor with one hint per column, so they are
    // ready before the mouse gets there.
    if (single && this._applies(document)) this._centerBand(uri, active.line);

    if (e.kind !== vscode.TextEditorSelectionChangeKind.Mouse || !single || !this._applies(document)) return;

    if (!selection.isEmpty) {
      // The mouse moved a little while the button was down after a click we
      // padded: VS Code selects from where the text ended to the mouse, over
      // the blanks just added. Make it the cursor at the mouse again.
      const padded = this._padded;
      if (padded && padded.uri === uri && selection.isSingleLine && selection.start.line === padded.line &&
          selection.start.character >= padded.start && document.getText(selection).trim() === '') {
        editor.selection = new vscode.Selection(active, active);
      }
      return;
    }

    const hover = this._hover;
    const lineLength = document.lineAt(active.line).text.length;
    if (!hover || hover.uri !== uri || hover.line !== active.line) {
      // A click at the end of a line whose column under the mouse is not known
      // (the hints with one per column had not come yet, or the mouse did not
      // move over them). VS Code may draw the cursor after a hint, away from
      // where typing goes: set it again at the end of the text so that it is
      // drawn there. The lines around it get one hint per column for the next click.
      if (active.character === lineLength) {
        this._trace('click on line', active.line, 'column unknown: cursor at the end of the text');
        editor.selection = new vscode.Selection(active, active);
      }
      return;
    }
    if (active.character !== lineLength || hover.column <= lineLength) return;

    this._trace('click on line', active.line, 'pad', lineLength, '->', hover.column);
    await this._moveTo(editor, active.line, hover.column);
  }

  // --- arrow keys (bound in package.json while the free cursor is on) ------

  // → is left to VS Code: at the end of the line it goes to the next line.

  // ↑ and ↓ keep the column: a shorter line is filled with blanks up to it.
  async _cursorVertical(delta) {
    const editor = this._arrowEditor();
    const active = editor && editor.selection.active;
    const line = active && active.line + delta;
    if (!editor || line < 0 || line >= editor.document.lineCount || active.character > this._config.maxColumn ||
        editor.document.lineAt(line).text.includes('\t')) {
      return vscode.commands.executeCommand(delta < 0 ? 'cursorUp' : 'cursorDown');
    }
    const uri = editor.document.uri.toString();
    if (this._padded && this._padded.uri === uri && this._padded.line !== line) await this._removePadding(editor);
    await this._moveTo(editor, line, active.character);
    editor.revealRange(new vscode.Range(line, active.character, line, active.character));
  }

  // The active editor if the arrow keys apply to it: one empty cursor.
  _arrowEditor() {
    const editor = vscode.window.activeTextEditor;
    return editor && this._applies(editor.document) && editor.selections.length === 1 && editor.selection.isEmpty
      ? editor : undefined;
  }

  // Puts the cursor at line:column, filling the line with blanks up to it if
  // it is shorter, and remembers the padding to take it away later.
  async _moveTo(editor, line, column) {
    if (column > editor.document.lineAt(line).text.length && !await this._pad(editor, line, column)) return;
    const target = new vscode.Position(line, column);
    editor.selection = new vscode.Selection(target, target);
  }

  // Fills the line with blanks up to column and remembers the padding to take
  // it away later. False if the edit was not applied (the document changed).
  async _pad(editor, line, column) {
    const document = editor.document;
    const uri = document.uri.toString();
    const length = document.lineAt(line).text.length;
    const before = document.version;
    const ok = await editor.edit(
      edit => edit.insert(new vscode.Position(line, length), ' '.repeat(column - length)),
      { undoStopBefore: true, undoStopAfter: true }
    );
    if (!ok) return false;
    const prev = this._padded && this._padded.uri === uri && this._padded.line === line ? this._padded : undefined;
    this._padded = {
      uri, line,
      start: prev ? Math.min(prev.start, length) : length,
      version: document.version,
      // Padding edits that undo takes away: only while nothing else came between.
      undos: !prev ? 1 : prev.undos && prev.version === before ? prev.undos + 1 : 0
    };
    return true;
  }

  // The mouse is over the free columns of a line: if the cursor is at the end of
  // that line, put one blank after it, so that a click beyond the end moves the
  // cursor in the document and onDidChangeTextEditorSelection reports it.
  async _arm(uri, line) {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.uri.toString() !== uri || !this._applies(editor.document)) return;
    if (editor.selections.length !== 1 || !editor.selection.isEmpty) return;
    const active = editor.selection.active;
    if (active.line !== line || line >= editor.document.lineCount) return;
    const text = editor.document.lineAt(line).text;
    if (active.character !== text.length || text.length >= this._config.maxColumn || text.includes('\t')) return;
    this._trace('arm line', line, 'at', text.length);
    if (!await this._pad(editor, line, text.length + 1)) return;
    // The insertion at the cursor may have moved it: put it back before the blank.
    const target = new vscode.Position(line, text.length);
    if (!editor.selection.active.isEqual(target)) editor.selection = new vscode.Selection(target, target);
  }

  async _removePadding(editor) {
    const padded = this._padded;
    this._padded = undefined;
    const document = editor.document;
    if (padded.line >= document.lineCount) return;

    if (padded.undos && document.version === padded.version && editor === vscode.window.activeTextEditor) {
      // Nothing changed since the padding: undo it, so the file is as it was
      // (clean again if it was clean), and keep the cursor where it went.
      const selections = editor.selections;
      for (let i = 0; i < padded.undos; i++) await vscode.commands.executeCommand('undo');
      editor.selections = selections;
      return;
    }

    const range = this._trailingPadding(document, padded);
    if (range) {
      await editor.edit(edit => edit.delete(range), { undoStopBefore: false, undoStopAfter: true });
    }
  }

  // Blanks at the end of the padded line, from where the padding started.
  _trailingPadding(document, padded) {
    if (padded.line >= document.lineCount) return undefined;
    const text = document.lineAt(padded.line).text;
    const from = Math.max(padded.start, text.trimEnd().length);
    return from < text.length ? new vscode.Range(padded.line, from, padded.line, text.length) : undefined;
  }

  async _leaveOtherEditor() {
    const padded = this._padded;
    if (!padded) return;
    const active = vscode.window.activeTextEditor;
    if (active && active.document.uri.toString() === padded.uri) return;
    this._padded = undefined;
    const document = vscode.workspace.textDocuments.find(d => d.uri.toString() === padded.uri);
    const range = document && this._trailingPadding(document, padded);
    if (range) {
      const edit = new vscode.WorkspaceEdit();
      edit.delete(document.uri, range);
      await vscode.workspace.applyEdit(edit);
    }
  }

  _onWillSave(e) {
    const padded = this._padded;
    if (!padded || padded.uri !== e.document.uri.toString()) return;
    const range = this._trailingPadding(e.document, padded);
    if (range) e.waitUntil(Promise.resolve([vscode.TextEdit.delete(range)]));
  }
}

module.exports = { VirtualSpace };
