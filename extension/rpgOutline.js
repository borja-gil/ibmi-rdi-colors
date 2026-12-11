'use strict';

// Parses an RPG source (RPG IV fixed and free format, RPG III) into the
// structure of the RDi Outline view:
//
//   Global definitions: files, data structures (with subfields), fields,
//                       constants, prototypes, indicators, key lists,
//                       parameter lists
//   Main procedure:     parameters (*ENTRY PLIST or main PI), subroutines
//   Procedures:         each one with its parameters and subroutines
//
// It does not use the vscode module, so it can be tested on its own.
// Lines and columns are 0-based. Every item is
//   { name, detail, line, col, endLine?, children? }

const IND_CODE = /^(\d\d|L[R1-9]|K[A-NP-Y]|H[1-9]|U[1-8]|O[A-GV]|MR|RT|1P)$/;
const IND_REF = /\*IN\(?\s*(\d\d|L[R1-9]|K[A-NP-Y]|H[1-9]|U[1-8]|O[A-GV]|MR|RT)\s*\)?(?![\w#@$])/gi;
// Texts of the items the parser names itself; the view passes them translated.
const TEXTS = {
  line: (n) => `line ${n}`,
  uses: (n) => (n === 1 ? '1 use' : `${n} uses`),
  unnamed: '(unnamed)'
};
const FIXED_SPECS = 'HFDICOPEL';
const EXTENDED_F2 = new Set(['EVAL', 'EVALR', 'EVAL-CORR', 'IF', 'ELSEIF', 'DOW', 'DOU', 'WHEN', 'FOR',
  'RETURN', 'CALLP', 'SELECT', 'ON-ERROR', 'XML-INTO', 'XML-SAX', 'DATA-INTO', 'DATA-GEN', 'SND-MSG']);

function col(text, from, to) {
  return text.substring(from - 1, to).trim();
}

// Drops a // comment that is not inside a string.
function stripComment(text) {
  let quote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'") quote = !quote;
    else if (!quote && c === '/' && text[i + 1] === '/') return text.substring(0, i);
  }
  return text;
}

function upper(name) {
  return name.toUpperCase();
}

class Outline {
  constructor(texts) {
    this.texts = texts;
    this.files = [];
    this.dataStructures = [];
    this.fields = [];
    this.constants = [];
    this.prototypes = [];
    this.indicators = [];
    this.keyLists = [];
    this.parmLists = [];
    this.mainParms = [];
    this.subroutines = [];
    this.procedures = [];
    this._known = new Set(); // names of DS, subfields, fields and constants
    this._inds = new Map();
  }

  define(list, item) {
    list.push(item);
    this._known.add(upper(item.name));
    return item;
  }

  // A field defined in calculations (result field with a length): only the
  // first definition counts, and not when it is declared elsewhere.
  defineCalcField(name, detail, line, column) {
    if (!name || this._known.has(upper(name))) return;
    this.define(this.fields, { name, detail, line, col: column });
  }

  useIndicator(code, line, column, text) {
    const key = upper(code);
    if (!IND_CODE.test(key)) return;
    let ind = this._inds.get(key);
    if (!ind) {
      ind = { name: '*IN' + key, detail: '', line, col: column, children: [] };
      this._inds.set(key, ind);
      this.indicators.push(ind);
    }
    if (ind.children.some((use) => use.line === line)) return;
    ind.children.push({ name: this.texts.line(line + 1), detail: text.trim().replace(/\s+/g, ' '), line, col: column });
  }

  finish() {
    for (const ind of this.indicators) {
      const n = ind.children.length;
      ind.detail = this.texts.uses(n);
    }
    delete this._known;
    delete this._inds;
    delete this.texts;
    return this;
  }
}

class Parser {
  constructor(lines, languageId, texts) {
    this.lines = lines;
    this.rpg3 = languageId === 'rpg';
    this.t = texts;
    this.out = new Outline(texts);
    this.proc = null;          // procedure being parsed
    this.sub = null;           // subroutine being parsed
    this.ds = null;            // data structure taking subfields
    this.pendingName = '';     // fixed D/P name continued with '...'
    this.list = null;          // KLIST / PLIST taking KFLD / PARM
    this.pi = null;            // procedure interface taking parameters
    this.pr = false;           // inside a prototype (its parameters are skipped)
    this.freeDs = null;        // free DS taking subfields (until END-DS)
    this.stmt = '';            // free statement being joined
    this.stmtLine = -1;
    this.stmtCol = 0;
  }

  parse() {
    const lines = this.lines;
    let allFree = lines.length > 0 && /^\*\*free/i.test(lines[0]);
    let freeBlock = false; // between /FREE and /END-FREE
    let sql = false;       // between C/EXEC SQL and C/END-EXEC

    for (let i = allFree ? 1 : 0; i < lines.length; i++) {
      const text = lines[i].replace(/\t/g, ' ');

      if (allFree) {
        this.free(text, i, 0);
        continue;
      }
      if (/^\*\*(ctdata|ftrans|alttseq|\s|$)/i.test(text)) break; // compile-time data

      const spec = text.charAt(5).toUpperCase();
      const c7 = text.charAt(6);

      if (c7 === '*') continue;
      if (c7 === '/' || (spec === ' ' && /^\s*\/\w/.test(text.substring(6)))) {
        const directive = text.substring(6).trim().toUpperCase();
        if (directive.startsWith('/FREE')) freeBlock = true;
        else if (directive.startsWith('/END-FREE')) freeBlock = false;
        else if (directive.startsWith('/EXEC')) sql = true;
        else if (directive.startsWith('/END-EXEC')) sql = false;
        continue;
      }
      if (sql) continue;
      if (c7 === '+') continue; // SQL continuation

      if (FIXED_SPECS.includes(spec) && spec !== ' ' && !freeBlock) {
        this.flushFree();
        if (text.substring(6, 8) === '//') continue;
        this.fixed(spec, text, i);
      } else if (spec === ' ' || freeBlock) {
        this.free(text.length > 7 ? ' '.repeat(7) + text.substring(7) : '', i, 7);
      }
    }
    this.flushFree();
    this.closeSub(lines.length - 1);
    this.closeProc(lines.length - 1);
    return this.out.finish();
  }

  // ---------------------------------------------------------------- fixed

  fixed(spec, text, i) {
    if (spec !== 'D' && spec !== 'I') this.ds = null;
    if (spec !== 'C') this.list = null;
    if (spec !== 'D') { this.pi = null; this.pr = false; }

    if (spec === 'F') this.fileSpec(text, i);
    else if (spec === 'D') this.dSpec(text, i);
    else if (spec === 'I' && this.rpg3) this.iSpec3(text, i);
    else if (spec === 'C') this.rpg3 ? this.cSpec3(text, i) : this.cSpec(text, i);
    else if (spec === 'P') this.pSpec(text, i);
  }

  fileSpec(text, i) {
    if (this.rpg3) {
      const name = col(text, 7, 14);
      if (!name) return;
      const detail = [col(text, 15, 16), col(text, 66, 66), col(text, 40, 46)].filter(Boolean).join(' ');
      this.out.files.push({ name, detail, line: i, col: 6 });
      return;
    }
    const name = col(text, 7, 16);
    if (!name) return;
    const detail = [col(text, 17, 18), col(text, 20, 20), col(text, 36, 42)].filter(Boolean).join(' ');
    this.out.files.push({ name, detail, line: i, col: 6 });
  }

  dSpec(text, i) {
    let name = col(text, 7, 21);
    if (name.endsWith('...')) {
      this.pendingName += name.slice(0, -3);
      return;
    }
    if (this.pendingName) {
      name = this.pendingName + name;
      this.pendingName = '';
    }
    const type = col(text, 24, 25).toUpperCase();
    const keywords = col(text, 44, 80);
    const size = this.dSize(text);
    const detail = [size, keywords].filter(Boolean).join(' ');

    if (type) {
      this.ds = null;
      this.pi = null;
      this.pr = false;
    }
    switch (type) {
      case 'DS': {
        const ds = { name: name || this.t.unnamed, detail: [col(text, 23, 23) === 'U' ? 'UDS' : '', size, keywords].filter(Boolean).join(' '), line: i, col: 6, children: [] };
        if (!this.proc) this.out.define(this.out.dataStructures, ds);
        this.ds = ds;
        return;
      }
      case 'S':
        if (!this.proc && name) this.out.define(this.out.fields, { name, detail, line: i, col: 6 });
        return;
      case 'C':
        if (!this.proc && name) this.out.define(this.out.constants, { name, detail: keywords, line: i, col: 6 });
        return;
      case 'PR':
        if (!this.proc && name) this.out.prototypes.push({ name, detail: keywords, line: i, col: 6 });
        this.pr = true;
        return;
      case 'PI':
        this.pi = this.proc ? this.proc.parms : this.out.mainParms;
        return;
      default:
        if (!name) return;
        if (this.ds) {
          this.ds.children.push({ name, detail, line: i, col: 7 });
          if (!this.proc) this.out._known.add(upper(name));
        } else if (this.pi) {
          this.pi.push({ name, detail, line: i, col: 7 });
        }
    }
  }

  dSize(text) {
    const from = col(text, 26, 32);
    const to = col(text, 33, 39);
    const type = col(text, 40, 40);
    const dec = col(text, 41, 42);
    if (!to && !type) return '';
    let size = from ? `${from}-${to}` : to;
    size += type;
    if (dec) size += ' ' + dec;
    return size;
  }

  // RPG III data structures: "IDSWORK      DS" and subfields in 44-58.
  iSpec3(text, i) {
    if (col(text, 19, 20).toUpperCase() === 'DS') {
      const name = col(text, 7, 12);
      const ds = { name: name || (col(text, 18, 18).toUpperCase() === 'U' ? '(LDA)' : this.t.unnamed), detail: [col(text, 18, 18) === 'U' ? 'UDS' : '', col(text, 48, 51)].filter(Boolean).join(' '), line: i, col: 6, children: [] };
      this.out.define(this.out.dataStructures, ds);
      this.ds = ds;
      return;
    }
    if (!this.ds) return;
    const name = col(text, 53, 58);
    if (!name || col(text, 7, 18)) { if (col(text, 7, 14)) this.ds = null; return; }
    const from = col(text, 44, 47);
    const to = col(text, 48, 51);
    const dec = col(text, 52, 52);
    this.ds.children.push({ name, detail: `${from}-${to}${dec ? ' ' + dec : ''}`, line: i, col: 52 });
    this.out._known.add(upper(name));
  }

  cSpec(text, i) {
    const opcode = col(text, 26, 35).toUpperCase().replace(/\(.*$/, '');
    const factor1 = col(text, 12, 25);
    const factor2 = col(text, 36, 49);
    const result = col(text, 50, 63);
    const len = col(text, 64, 68);
    const dec = col(text, 69, 70);

    for (const [from, to] of [[10, 11], [71, 72], [73, 74], [75, 76]]) {
      const code = col(text, from, to);
      if (code) this.out.useIndicator(code, i, from - 1, text.substring(6));
    }
    const level = col(text, 7, 8);
    if (level && level.toUpperCase() !== 'SR' && level.toUpperCase() !== 'AN' && level.toUpperCase() !== 'OR') {
      this.out.useIndicator(level, i, 6, text.substring(6));
    }
    this.indicatorRefs(text.substring(11), i, 11, text.substring(6));

    this.calc(opcode, factor1, factor2, result, len, dec, i, { f1: 11, f2: 35, res: 49 }, text);
  }

  cSpec3(text, i) {
    const opcode = col(text, 28, 32).toUpperCase();
    const factor1 = col(text, 18, 27);
    const factor2 = col(text, 33, 42);
    const result = col(text, 43, 48);
    const len = col(text, 49, 51);
    const dec = col(text, 52, 52);

    for (const [from, to] of [[10, 11], [13, 14], [16, 17], [54, 55], [56, 57], [58, 59]]) {
      const code = col(text, from, to);
      if (code) this.out.useIndicator(code, i, from - 1, text.substring(6));
    }
    const level = col(text, 7, 8);
    if (level && !['SR', 'AN', 'OR'].includes(level.toUpperCase())) this.out.useIndicator(level, i, 6, text.substring(6));
    this.indicatorRefs(text.substring(17), i, 17, text.substring(6));

    this.calc(opcode, factor1, factor2, result, len, dec, i, { f1: 17, f2: 32, res: 42 }, text);
  }

  // What the fixed calculation specs of RPG IV and RPG III have in common.
  calc(opcode, factor1, factor2, result, len, dec, i, at, text) {
    if (opcode !== 'KFLD' && opcode !== 'PARM') this.list = null;
    // Extended factor 2 (EVAL, IF...): the expression runs over the result
    // and length columns, so they hold no field.
    if (EXTENDED_F2.has(opcode)) {
      result = '';
      len = '';
    }
    if (!/^[\w#@$]+(\(.*\))?$/.test(result)) result = '';
    if (!/^\d+$/.test(len) || (dec && !/^\d+$/.test(dec))) { len = ''; dec = ''; }

    switch (opcode) {
      case 'BEGSR':
        this.beginSub(factor1, i, at.f1);
        return;
      case 'ENDSR':
        this.closeSub(i);
        return;
      case 'EXSR':
        this.call(factor2, i, at.f2);
        return;
      case 'KLIST': {
        const list = { name: factor1, detail: '', line: i, col: at.f1, children: [] };
        this.out.keyLists.push(list);
        this.list = list;
        return;
      }
      case 'PLIST': {
        if (upper(factor1) === '*ENTRY') {
          this.list = { children: this.proc ? this.proc.parms : this.out.mainParms };
        } else {
          const list = { name: factor1, detail: '', line: i, col: at.f1, children: [] };
          this.out.parmLists.push(list);
          this.list = list;
        }
        return;
      }
      case 'KFLD':
      case 'PARM':
        if (this.list && result) {
          this.list.children.push({ name: result, detail: len ? `${len}${dec ? ' ' + dec : ''}` : '', line: i, col: at.res });
        }
        break;
    }
    if (/^CAS/.test(opcode) && result) this.call(result, i, at.res);
    if (result && len && !this.proc) {
      this.out.defineCalcField(result, `${len}${dec ? ' ' + dec : ''}`, i, at.res);
    }
  }

  pSpec(text, i) {
    let name = col(text, 7, 21);
    if (name.endsWith('...')) {
      this.pendingName += name.slice(0, -3);
      return;
    }
    if (this.pendingName) {
      name = this.pendingName + name;
      this.pendingName = '';
    }
    const be = col(text, 24, 24).toUpperCase();
    if (be === 'B') this.beginProc(name, col(text, 44, 80), i, 6);
    else if (be === 'E') { this.closeSub(i); this.closeProc(i); }
  }

  indicatorRefs(part, i, offset, lineText) {
    IND_REF.lastIndex = 0;
    let m;
    while ((m = IND_REF.exec(part))) this.out.useIndicator(m[1], i, offset + m.index, lineText);
  }

  // ----------------------------------------------------------------- free

  free(text, i, offset) {
    const code = stripComment(text);
    if (!code.trim()) return;
    if (!this.stmt) {
      this.stmtLine = i;
      this.stmtCol = code.search(/\S/);
    }
    this.indicatorRefs(code, i, 0, text);
    this.stmt += ' ' + code;
    if (/;\s*$/.test(code) || /;/.test(code)) {
      // A line may hold more than one statement.
      const parts = this.stmt.split(';');
      const rest = parts.pop();
      for (const part of parts) this.statement(part.trim(), this.stmtLine, this.stmtCol);
      this.stmt = rest.trim() ? rest : '';
      if (this.stmt) { this.stmtLine = i; this.stmtCol = 0; }
    }
  }

  flushFree() {
    if (this.stmt.trim()) this.statement(this.stmt.trim(), this.stmtLine, this.stmtCol);
    this.stmt = '';
  }

  statement(s, i, column) {
    if (!s) return;
    const m = /^([\w-]+)\s*(.*)$/s.exec(s);
    if (!m) return;
    const op = m[1].toUpperCase();
    const rest = m[2].trim();
    const nameOf = (r) => (/^([\w#@$*]+)\s*(.*)$/s.exec(r) || [null, '', ''])[1];
    const after = (r) => (/^[\w#@$*]+\s*(.*)$/s.exec(r) || [null, ''])[1].replace(/\s+/g, ' ').trim();

    // Inside a prototype only END-PR matters.
    if (this.pr) {
      if (op === 'END-PR') this.pr = false;
      return;
    }
    if (this.pi) {
      if (op === 'END-PI') { this.pi = null; return; }
      const name = op === 'DCL-PARM' ? nameOf(rest) : m[1];
      const detail = op === 'DCL-PARM' ? after(rest) : rest.replace(/\s+/g, ' ');
      this.pi.push({ name, detail, line: i, col: column });
      return;
    }
    if (this.freeDs) {
      if (op === 'END-DS') { this.freeDs = null; return; }
      const name = op === 'DCL-SUBF' ? nameOf(rest) : m[1];
      const detail = op === 'DCL-SUBF' ? after(rest) : rest.replace(/\s+/g, ' ');
      this.freeDs.children.push({ name, detail, line: i, col: column });
      if (!this.proc) this.out._known.add(upper(name));
      return;
    }

    switch (op) {
      case 'DCL-F':
        if (!this.proc) this.out.files.push({ name: nameOf(rest), detail: after(rest), line: i, col: column });
        return;
      case 'DCL-DS': {
        const name = nameOf(rest);
        const detail = after(rest);
        const ds = { name: name, detail, line: i, col: column, children: [] };
        if (!this.proc) this.out.define(this.out.dataStructures, ds);
        // LIKEDS/LIKEREC and END-DS on the same statement take no subfields.
        if (!/\b(likeds|likerec)\s*\(/i.test(detail) && !/\bend-ds\b/i.test(detail)) this.freeDs = ds;
        return;
      }
      case 'DCL-S':
        if (!this.proc) this.out.define(this.out.fields, { name: nameOf(rest), detail: after(rest), line: i, col: column });
        return;
      case 'DCL-C':
        if (!this.proc) this.out.define(this.out.constants, { name: nameOf(rest), detail: after(rest), line: i, col: column });
        return;
      case 'DCL-PR':
        if (!this.proc) this.out.prototypes.push({ name: nameOf(rest), detail: after(rest), line: i, col: column });
        if (!/\bend-pr\b/i.test(rest)) this.pr = true;
        return;
      case 'DCL-PI':
        if (!/\bend-pi\b/i.test(rest)) this.pi = this.proc ? this.proc.parms : this.out.mainParms;
        return;
      case 'DCL-PROC':
        this.beginProc(nameOf(rest), after(rest), i, column);
        return;
      case 'END-PROC':
        this.closeSub(i);
        this.closeProc(i);
        return;
      case 'BEGSR':
        this.beginSub(nameOf(rest), i, column);
        return;
      case 'ENDSR':
        this.closeSub(i);
        return;
      case 'EXSR':
        this.call(nameOf(rest), i, column);
        return;
    }
  }

  // --------------------------------------------------- subroutines, procs

  beginSub(name, i, column) {
    this.closeSub(i - 1);
    if (!name) return;
    this.sub = { name, detail: '', line: i, col: column, endLine: i, children: [] };
    (this.proc ? this.proc.subs : this.out.subroutines).push(this.sub);
  }

  closeSub(i) {
    if (!this.sub) return;
    this.sub.endLine = Math.max(this.sub.line, i);
    this.sub = null;
  }

  // EXSR / CASxx inside a subroutine: listed under it.
  call(name, i, column) {
    if (!this.sub || !name) return;
    if (this.sub.children.some((c) => upper(c.name) === upper(name))) return;
    this.sub.children.push({ name, detail: this.t.line(i + 1), line: i, col: column });
  }

  beginProc(name, detail, i, column) {
    this.closeSub(i - 1);
    this.closeProc(i - 1);
    this.proc = { name, detail: /\bexport\b/i.test(detail) ? 'export' : '', line: i, col: column, endLine: i, parms: [], subs: [] };
    this.out.procedures.push(this.proc);
  }

  closeProc(i) {
    if (!this.proc) return;
    this.proc.endLine = Math.max(this.proc.line, i);
    this.proc = null;
  }
}

function parseRpg(text, languageId, texts = {}) {
  const lines = text.split(/\r?\n/);
  return new Parser(lines, languageId, { ...TEXTS, ...texts }).parse();
}

module.exports = { parseRpg };
