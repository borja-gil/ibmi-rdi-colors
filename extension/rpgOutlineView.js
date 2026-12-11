'use strict';

const vscode = require('vscode');
const { parseRpg } = require('./rpgOutline');

// "RDi Outline" view: the outline of the RPG source in the active editor,
// grouped as in the Outline view of RDi:
//
//   Global definitions > Files, Data structures, Fields, Constants,
//                        Prototypes, Indicators, Key lists, Parameter lists
//   Main procedure     > Parameters, Subroutines
//   Procedures         > each one with its Parameters and Subroutines
//
// Click an item to go to its line. The view follows the cursor (it selects
// the subroutine or procedure the cursor is in) and can sort by name, as RDi
// does, or by position in the source.

const VIEW_ID = 'ibmiRdiColors.rpgOutline';
const LANGUAGES = ['rpgle', 'rpg'];
const SORT_SETTING = 'rpgOutline.sortByName';

const TEXTS = {
  en: {
    global: 'Global definitions', files: 'Files', ds: 'Data structures', fields: 'Fields',
    constants: 'Constants', prototypes: 'Prototypes', indicators: 'Indicators', klists: 'Key lists',
    plists: 'Parameter lists', main: 'Main procedure', parms: 'Parameters', subs: 'Subroutines',
    procs: 'Procedures', empty: 'empty', goTo: 'Go to line',
    lines: (a, b) => `lines ${a}-${b}`,
    noSource: 'Open an RPG source (RPGLE, SQLRPGLE or RPG) to see its outline.',
    parser: {}
  },
  es: {
    global: 'Definiciones globales', files: 'Archivos', ds: 'Estructuras de datos', fields: 'Campos',
    constants: 'Constantes', prototypes: 'Prototipos', indicators: 'Indicadores', klists: 'Listas de claves',
    plists: 'Listas de parámetros', main: 'Procedimiento principal', parms: 'Parámetros', subs: 'Subrutinas',
    procs: 'Procedimientos', empty: 'vacío', goTo: 'Ir a la línea',
    lines: (a, b) => `líneas ${a}-${b}`,
    noSource: 'Abre un fuente RPG (RPGLE, SQLRPGLE o RPG) para ver su esquema.',
    parser: {
      line: (n) => `línea ${n}`,
      uses: (n) => (n === 1 ? '1 uso' : `${n} usos`),
      unnamed: '(sin nombre)'
    }
  }
};
const T = TEXTS[(vscode.env.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en'];

const ICONS = {
  group: 'symbol-namespace',
  file: 'symbol-file',
  ds: 'symbol-structure',
  subfield: 'symbol-field',
  field: 'symbol-variable',
  constant: 'symbol-constant',
  prototype: 'symbol-interface',
  indicator: 'symbol-boolean',
  use: 'debug-stackframe-dot',
  klist: 'key',
  plist: 'list-unordered',
  parm: 'symbol-parameter',
  subroutine: 'symbol-method',
  call: 'debug-step-into',
  procedure: 'symbol-function'
};

// Which kind each child of a kind is.
const CHILD_KIND = { ds: 'subfield', indicator: 'use', klist: 'parm', plist: 'parm', subroutine: 'call' };

class Node {
  constructor(id, label, kind, parent) {
    this.id = id;
    this.label = label;
    this.kind = kind;
    this.parent = parent;
    this.children = [];
    this.item = null;      // the parsed item (null for groups)
    this.expanded = false; // initial state of a group
  }
}

class RpgOutlineProvider {
  constructor() {
    this._onDidChange = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChange.event;
    this.roots = [];
    this.uri = null;
    this.ranged = []; // subroutines and procedures, to follow the cursor
  }

  sortByName() {
    return vscode.workspace.getConfiguration('ibmiRdiColors').get(SORT_SETTING, true);
  }

  update(document) {
    if (!document || !LANGUAGES.includes(document.languageId)) {
      this.roots = [];
      this.ranged = [];
      this.uri = null;
    } else {
      this.uri = document.uri;
      this.build(parseRpg(document.getText(), document.languageId, T.parser));
    }
    this._onDidChange.fire();
  }

  build(outline) {
    const byName = this.sortByName();
    const order = (list) => byName
      ? [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
      : list;
    this.ranged = [];

    const group = (parent, id, label, expanded) => {
      const node = new Node(parent ? `${parent.id}/${id}` : id, label, 'group', parent);
      node.expanded = expanded;
      if (parent) parent.children.push(node);
      return node;
    };
    const items = (parent, list, kind, sort = true) => {
      const seen = new Map();
      for (const item of sort ? order(list) : list) {
        // Ids must be unique: the same name may appear twice (a call listed
        // twice, a subfield in two data structures...).
        const key = `${kind}:${item.name}`.toUpperCase();
        const n = (seen.get(key) || 0) + 1;
        seen.set(key, n);
        const node = new Node(`${parent.id}/${key}${n > 1 ? '#' + n : ''}`, item.name, kind, parent);
        node.item = item;
        parent.children.push(node);
        if (item.endLine != null) this.ranged.push(node);
        if (item.children && item.children.length) {
          // Subfields, key fields, parameters, uses and calls keep the source order.
          items(node, item.children, CHILD_KIND[kind] || 'parm', false);
        }
      }
    };
    const section = (parent, id, label, list, kind, expanded = false, sort = true) => {
      if (!list.length) return;
      items(group(parent, id, `${label} (${list.length})`, expanded), list, kind, sort);
    };

    const global = group(null, 'global', T.global, true);
    section(global, 'files', T.files, outline.files, 'file');
    section(global, 'ds', T.ds, outline.dataStructures, 'ds');
    section(global, 'fields', T.fields, outline.fields, 'field');
    section(global, 'constants', T.constants, outline.constants, 'constant');
    section(global, 'prototypes', T.prototypes, outline.prototypes, 'prototype');
    section(global, 'indicators', T.indicators, outline.indicators, 'indicator');
    section(global, 'klists', T.klists, outline.keyLists, 'klist');
    section(global, 'plists', T.plists, outline.parmLists, 'plist');

    const main = group(null, 'main', T.main, true);
    section(main, 'parms', T.parms, outline.mainParms, 'parm', false, false);
    section(main, 'subs', T.subs, outline.subroutines, 'subroutine', true);

    this.roots = [global, main];
    if (outline.procedures.length) {
      const procs = group(null, 'procs', `${T.procs} (${outline.procedures.length})`, true);
      for (const proc of order(outline.procedures)) {
        const node = new Node(`${procs.id}/${proc.name.toUpperCase()}`, proc.name, 'procedure', procs);
        node.item = proc;
        procs.children.push(node);
        this.ranged.push(node);
        section(node, 'parms', T.parms, proc.parms, 'parm', false, false);
        section(node, 'subs', T.subs, proc.subs, 'subroutine', true);
      }
      this.roots.push(procs);
    }
    for (const root of this.roots) if (!root.children.length) root.label += ` (${T.empty})`;
  }

  getChildren(node) {
    return node ? node.children : this.roots;
  }

  getParent(node) {
    return node.parent;
  }

  getTreeItem(node) {
    let state = vscode.TreeItemCollapsibleState.None;
    if (node.children.length) {
      state = node.kind === 'group' && node.expanded
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed;
    }
    const treeItem = new vscode.TreeItem(node.label, state);
    treeItem.id = node.id;
    treeItem.iconPath = new vscode.ThemeIcon(ICONS[node.kind] || 'symbol-misc');
    const item = node.item;
    if (item) {
      treeItem.description = item.detail || '';
      const lines = item.endLine != null && item.endLine > item.line
        ? T.lines(item.line + 1, item.endLine + 1)
        : T.parser.line ? T.parser.line(item.line + 1) : `line ${item.line + 1}`;
      treeItem.tooltip = `${node.label}${item.detail ? '  ' + item.detail : ''}\n${lines}`;
      treeItem.command = {
        command: 'ibmiRdiColors.rpgOutline.reveal',
        title: T.goTo,
        arguments: [this.uri, item.line, item.col]
      };
    }
    return treeItem;
  }

  // Innermost subroutine or procedure that holds the line.
  nodeAt(line) {
    let best = null;
    for (const node of this.ranged) {
      const { line: from, endLine: to } = node.item;
      if (line >= from && line <= to && (!best || from >= best.item.line)) best = node;
    }
    return best;
  }
}

function registerRpgOutline(context) {
  const provider = new RpgOutlineProvider();
  const view = vscode.window.createTreeView(VIEW_ID, { treeDataProvider: provider, showCollapseAll: true });
  context.subscriptions.push(view);

  let timer = null;
  const refresh = (editor, delay = 0) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const document = editor && editor.document;
      provider.update(document);
      view.description = provider.uri ? document.fileName.split(/[\\/]/).pop() : '';
      view.message = provider.uri ? undefined : T.noSource;
      follow(editor);
    }, delay);
  };

  // Selects the subroutine or procedure the cursor is in.
  let lastFollowed = null;
  const follow = (editor) => {
    if (!view.visible || !editor || !provider.uri) return;
    if (editor.document.uri.toString() !== provider.uri.toString()) return;
    const node = provider.nodeAt(editor.selection.active.line);
    if (!node || node === lastFollowed) return;
    lastFollowed = node;
    view.reveal(node, { select: true, focus: false, expand: false }).then(undefined, () => {});
  };

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => { lastFollowed = null; refresh(editor); }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      const editor = vscode.window.activeTextEditor;
      if (editor && e.document === editor.document && LANGUAGES.includes(e.document.languageId)) refresh(editor, 600);
    }),
    vscode.workspace.onDidOpenTextDocument((document) => {
      // The language of a member may be set after the editor is shown.
      const editor = vscode.window.activeTextEditor;
      if (editor && editor.document === document) refresh(editor);
    }),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      if (e.textEditor === vscode.window.activeTextEditor) follow(e.textEditor);
    }),
    view.onDidChangeVisibility(() => { lastFollowed = null; follow(vscode.window.activeTextEditor); }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(`ibmiRdiColors.${SORT_SETTING}`)) refresh(vscode.window.activeTextEditor);
    }),
    vscode.commands.registerCommand('ibmiRdiColors.rpgOutline.reveal', async (uri, line, column) => {
      // Reuse the editor already showing the source, in its own group: with no group given,
      // a locked group makes VS Code open the source in a new, empty-looking group.
      const key = uri.toString();
      const shown = vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === key);
      const editor = shown
        ? await vscode.window.showTextDocument(shown.document, { viewColumn: shown.viewColumn, preserveFocus: false })
        : await vscode.window.showTextDocument(uri, { preserveFocus: false });
      const position = new vscode.Position(line, column || 0);
      editor.selection = new vscode.Selection(position, position);
      editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }),
    vscode.commands.registerCommand('ibmiRdiColors.rpgOutline.sortByName', () =>
      vscode.workspace.getConfiguration('ibmiRdiColors').update(SORT_SETTING, true, vscode.ConfigurationTarget.Global)),
    vscode.commands.registerCommand('ibmiRdiColors.rpgOutline.sortByPosition', () =>
      vscode.workspace.getConfiguration('ibmiRdiColors').update(SORT_SETTING, false, vscode.ConfigurationTarget.Global)),
    vscode.commands.registerCommand('ibmiRdiColors.rpgOutline.refresh', () => refresh(vscode.window.activeTextEditor))
  );

  refresh(vscode.window.activeTextEditor);
}

module.exports = { registerRpgOutline, RpgOutlineProvider };
