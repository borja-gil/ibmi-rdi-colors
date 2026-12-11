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
// Ctrl+Alt+Up/Down (VS Code's add cursor above/below, for typing on several
// lines at once) keep the column too: VS Code adds the cursor at the end of a
// shorter line, and the extension then pads that line and moves the cursor to
// the column (see _alignAddedCursors). Each padded line is cleaned up when it
// no longer has a cursor.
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
    this._padded = undefined;     // { uri, lines: Map line -> start, version, undos } lines we padded
    this._lastCursors = undefined; // { editor, selections } at the last selection change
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
    if (!e.contentChanges.length) return;
    this._shiftPadded(e);
    if (!this._applies(e.document)) return;
    const editor = vscode.window.visibleTextEditors.find(ed => ed.document === e.document);
    if (!editor) return;
    // The cursor may still be where it was before the change: take both lines.
    const lines = new Set(editor.selections.map(s => s.active.line));
    for (const c of e.contentChanges) {
      lines.add(c.range.start.line + c.text.split('\n').length - 1);
    }
    this._skipLines = { uri: e.document.uri.toString(), lines };
  }

  // Lines added or deleted above a padded line move it: keep its number right.
  // A padded line joined to the one before it is forgotten.
  _shiftPadded(e) {
    const padded = this._padded;
    if (!padded || padded.uri !== e.document.uri.toString()) return;
    const moved = new Map();
    for (const [line, start] of padded.lines) {
      let target = line;
      let keep = true;
      for (const c of e.contentChanges) {
        if (c.range.end.line < line) {
          target += c.text.split('\n').length - 1 - (c.range.end.line - c.range.start.line);
        } else if (c.range.start.line < line) {
          keep = false;
        }
      }
      if (keep) moved.set(target, start);
    }
    padded.lines = moved;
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

    // Padded lines that no longer have a cursor.
    if (this._padded && this._padded.uri === uri) {
      const cursorLines = new Set(editor.selections.map(s => s.active.line));
      const leaving = [...this._padded.lines.keys()].filter(line => !cursorLines.has(line));
      if (leaving.length) await this._removePadding(editor, leaving);
    }

    // Cursors added from the keyboard (Ctrl+Alt+Up/Down) on shorter lines.
    const prev = this._lastCursors && this._lastCursors.editor === editor ? this._lastCursors.selections : undefined;
    this._lastCursors = { editor, selections: e.selections };
    if (prev && e.kind === vscode.TextEditorSelectionChangeKind.Keyboard && this._applies(document) &&
        await this._alignAddedCursors(editor, prev, e.selections)) {
      return;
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
      const start = padded && padded.uri === uri ? padded.lines.get(selection.start.line) : undefined;
      if (start !== undefined && selection.isSingleLine &&
          selection.start.character >= start && document.getText(selection).trim() === '') {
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
    if (this._padded && this._padded.uri === uri) {
      await this._removePadding(editor, [...this._padded.lines.keys()].filter(l => l !== line));
    }
    await this._moveTo(editor, line, active.character);
    editor.revealRange(new vscode.Range(line, active.character, line, active.character));
  }

  // Ctrl+Alt+Up/Down (VS Code's add cursor above/below) put the new cursor at
  // the end of a shorter line. When the keyboard only added cursors, each one
  // that went to the end of its line is moved to the column of the cursor next
  // to it (the line above or below), padding the line with blanks up to it.
  // This works whatever keys the commands are bound to. True if it moved any.
  async _alignAddedCursors(editor, prev, now) {
    if (now.length <= prev.length || now.some(s => !s.isEmpty) || prev.some(s => !s.isEmpty)) return false;
    if (!prev.every(p => now.some(s => s.active.isEqual(p.active)))) return false;
    // More keys may have come since this event: only act on what is still there.
    const current = editor.selections;
    if (current.length !== now.length || current.some((s, i) => !s.isEqual(now[i]))) return false;
    const document = editor.document;
    const targets = new Map(); // index in now -> column
    const columns = new Map(); // line -> column it is padded up to
    now.forEach((s, i) => {
      if (prev.some(p => p.active.isEqual(s.active))) return;
      const { line, character } = s.active;
      const text = document.lineAt(line).text;
      if (character !== text.length || text.includes('\t')) return;
      let column = 0;
      for (const p of prev) {
        if (Math.abs(p.active.line - line) === 1 && !document.lineAt(p.active.line).text.includes('\t')) {
          column = Math.max(column, p.active.character);
        }
      }
      if (column <= character || column > this._config.maxColumn) return;
      targets.set(i, column);
      columns.set(line, Math.max(columns.get(line) || 0, column));
    });
    if (!targets.size) return false;
    this._trace('align added cursors', [...targets].map(([i, c]) => `${now[i].active.line}:${c}`).join(' '));
    if (!await this._pad(editor, columns)) return false;
    editor.selections = now.map((s, i) => {
      if (!targets.has(i)) return s;
      const target = new vscode.Position(s.active.line, targets.get(i));
      return new vscode.Selection(target, target);
    });
    return true;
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
    if (column > editor.document.lineAt(line).text.length && !await this._pad(editor, new Map([[line, column]]))) return;
    const target = new vscode.Position(line, column);
    editor.selection = new vscode.Selection(target, target);
  }

  // Fills each line with blanks up to its column (Map line -> column), in one
  // edit, and remembers the padding to take it away later. False if the edit
  // was not applied (the document changed).
  async _pad(editor, columns) {
    const document = editor.document;
    const uri = document.uri.toString();
    const lengths = new Map();
    for (const [line, column] of columns) {
      const length = document.lineAt(line).text.length;
      if (column > length) lengths.set(line, length);
    }
    if (!lengths.size) return true;
    const before = document.version;
    const ok = await editor.edit(
      edit => lengths.forEach((length, line) =>
        edit.insert(new vscode.Position(line, length), ' '.repeat(columns.get(line) - length))),
      { undoStopBefore: true, undoStopAfter: true }
    );
    if (!ok) return false;
    const prev = this._padded && this._padded.uri === uri ? this._padded : undefined;
    const lines = prev ? prev.lines : new Map();
    lengths.forEach((length, line) => lines.set(line, lines.has(line) ? Math.min(lines.get(line), length) : length));
    this._padded = {
      uri, lines,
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
    if (!await this._pad(editor, new Map([[line, text.length + 1]]))) return;
    // The insertion at the cursor may have moved it: put it back before the blank.
    const target = new vscode.Position(line, text.length);
    if (!editor.selection.active.isEqual(target)) editor.selection = new vscode.Selection(target, target);
  }

  // Takes the padding away from the given lines (all of them if none given).
  async _removePadding(editor, lines) {
    const padded = this._padded;
    if (!padded) return;
    const leaving = lines ? lines.filter(line => padded.lines.has(line)) : [...padded.lines.keys()];
    if (!leaving.length) return;
    const document = editor.document;
    const all = leaving.length === padded.lines.size;
    const entries = leaving.map(line => [line, padded.lines.get(line)]);

    if (all) {
      this._padded = undefined;
      if (padded.undos && document.version === padded.version && editor === vscode.window.activeTextEditor) {
        // Nothing changed since the padding: undo it, so the file is as it was
        // (clean again if it was clean), and keep the cursors where they went.
        const selections = editor.selections;
        for (let i = 0; i < padded.undos; i++) await vscode.commands.executeCommand('undo');
        editor.selections = selections;
        return;
      }
    } else {
      // Some padded lines keep a cursor: delete the blanks of the others, so
      // undo can no longer take the padding away cleanly.
      leaving.forEach(line => padded.lines.delete(line));
      padded.undos = 0;
    }

    const ranges = this._paddingRanges(document, entries);
    if (ranges.length) {
      await editor.edit(edit => ranges.forEach(range => edit.delete(range)), { undoStopBefore: false, undoStopAfter: true });
    }
  }

  // Blanks at the end of each padded line ([line, start] pairs), from where
  // its padding started.
  _paddingRanges(document, entries) {
    const ranges = [];
    for (const [line, start] of entries) {
      if (line >= document.lineCount) continue;
      const text = document.lineAt(line).text;
      const from = Math.max(start, text.trimEnd().length);
      if (from < text.length) ranges.push(new vscode.Range(line, from, line, text.length));
    }
    return ranges;
  }

  async _leaveOtherEditor() {
    const padded = this._padded;
    if (!padded) return;
    const active = vscode.window.activeTextEditor;
    if (active && active.document.uri.toString() === padded.uri) return;
    this._padded = undefined;
    const document = vscode.workspace.textDocuments.find(d => d.uri.toString() === padded.uri);
    const ranges = document ? this._paddingRanges(document, padded.lines) : [];
    if (ranges.length) {
      const edit = new vscode.WorkspaceEdit();
      ranges.forEach(range => edit.delete(document.uri, range));
      await vscode.workspace.applyEdit(edit);
    }
  }

  _onWillSave(e) {
    const padded = this._padded;
    if (!padded || padded.uri !== e.document.uri.toString()) return;
    const ranges = this._paddingRanges(e.document, padded.lines);
    if (ranges.length) e.waitUntil(Promise.resolve(ranges.map(range => vscode.TextEdit.delete(range))));
  }
}

module.exports = { VirtualSpace };
