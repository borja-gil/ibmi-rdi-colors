'use strict';

const vscode = require('vscode');

// Document symbols for DDS sources (PF, LF, DSPF, PRTF, ICFF): record formats
// and, under each one, its fields, keys and join specs. VS Code uses them for
// the breadcrumbs, the Outline view, Go to Symbol (Ctrl+Shift+O) and sticky
// scroll, so you can see which record format the cursor is in.
//
// DDS is fixed format (1-based positions):
//   6      form type (A, may be blank)
//   7      '*' = comment line
//   17     name type: R record, K key, S/O select/omit, J join, H help, blank = field
//   19-28  name
//   30-34  length, 35 data type, 36-37 decimals, 38 usage
//   39-41  line, 42-44 position (DSPF/PRTF)

const DDS_LANGUAGES = ['dds.pf', 'dds.lf', 'dds.dspf', 'dds.prtf', 'dds.icff'];

function col(text, from, to) {
  return text.substring(from - 1, to).trim();
}

function parseLine(text) {
  if (text.length < 17 || text.charAt(6) === '*') return null;
  const type = text.charAt(16).toUpperCase();
  const name = col(text, 19, 28);
  // A line with no name but a line/position is a constant (DSPF/PRTF).
  const constant = !name && col(text, 39, 44) !== '';
  return { type, name, constant };
}

function fieldDetail(text) {
  const parts = [];
  const length = col(text, 30, 34);
  const dataType = col(text, 35, 35);
  const decimals = col(text, 36, 37);
  const usage = col(text, 38, 38);
  if (length || dataType) {
    let size = length + dataType;
    if (decimals) size += ' ' + decimals;
    parts.push(size);
  }
  if (usage) parts.push(usage);
  const line = col(text, 39, 41);
  const pos = col(text, 42, 44);
  if (line || pos) parts.push(`${line} ${pos}`.trim());
  return parts.join('  ');
}

function nameRange(lineNo, text, name) {
  const start = text.indexOf(name, 18);
  return new vscode.Range(lineNo, start, lineNo, start + name.length);
}

// Closes a symbol: its range ends at the end of the last line it owns.
function close(symbol, lastLine, document) {
  if (!symbol) return;
  symbol.range = new vscode.Range(symbol.range.start, document.lineAt(lastLine).range.end);
}

class DdsSymbolProvider {
  provideDocumentSymbols(document) {
    const records = [];
    let record = null;
    let child = null;
    let lastLine = -1; // last non-comment line seen

    for (let i = 0; i < document.lineCount; i++) {
      const text = document.lineAt(i).text;
      const spec = parseLine(text);
      if (!spec) continue;

      if (spec.type === 'R' && spec.name) {
        close(child, lastLine, document);
        close(record, lastLine, document);
        child = null;
        const range = nameRange(i, text, spec.name);
        record = new vscode.DocumentSymbol(spec.name, '', vscode.SymbolKind.Struct, range, range);
        records.push(record);
      } else if (record && spec.name && ' KJ'.includes(spec.type)) {
        close(child, lastLine, document);
        const range = nameRange(i, text, spec.name);
        const kind = spec.type === 'K' ? vscode.SymbolKind.Key
          : spec.type === 'J' ? vscode.SymbolKind.Interface
          : vscode.SymbolKind.Field;
        const detail = spec.type === 'K' ? 'key' : spec.type === 'J' ? 'join' : fieldDetail(text);
        child = new vscode.DocumentSymbol(spec.name, detail, kind, range, range);
        record.children.push(child);
      } else if (record && (spec.type !== ' ' || spec.constant)) {
        // Constants, select/omit, help specs...: they end the current field or key.
        close(child, lastLine, document);
        child = null;
      }
      lastLine = i;
    }

    if (lastLine >= 0) {
      close(child, lastLine, document);
      close(record, lastLine, document);
    }
    return records;
  }
}

function registerDdsSymbols(context) {
  const selector = DDS_LANGUAGES.map((language) => ({ language }));
  context.subscriptions.push(
    vscode.languages.registerDocumentSymbolProvider(selector, new DdsSymbolProvider(), { label: 'DDS' })
  );
}

module.exports = { registerDdsSymbols, DdsSymbolProvider, parseLine, fieldDetail };
