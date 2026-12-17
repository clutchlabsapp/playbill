#!/usr/bin/env node
// Turns Playwright test files into Mermaid diagrams in one Markdown file.
// Each test.describe becomes a heading with a diagram of its tests under it,
// and a contents list at the top links to every heading.
//
// Usage:  node playbill.js [folder] [output file]
//   folder       where to look for test files (default: current folder)
//   output file  default: test-diagrams.md (GitHub and VS Code show the diagrams)
//
// Needs only Node (already installed wherever Playwright runs). Nothing else to install.

const fs = require('fs');
const path = require('path');

// Plain-language text for your own helper functions.
// Each one gets the call's arguments as written (strings without quotes).
// Helpers not listed here get their name split into words, e.g. blockOutsideRequests -> "Block outside requests".
const HELPERS = {
  logIn: (args) => `Log in as ${args[1]}`,
  blockOutsideRequests: () => 'Block outside websites',
};

// Colors
const STYLE = {
  action: 'fill:#EEEDFE,stroke:#534AB7,color:#3C3489',
  check: 'fill:#E1F5EE,stroke:#0F6E56,color:#085041',
  test: 'fill:#F1F1EF,stroke:#C8C8C8',
  turn: 'font-size:30px,font-weight:bold,color:#333333,-webkit-text-stroke:1.5px #333333',
};

const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
let SRC = '';

// ---------- finding and reading files ----------

function findFiles(dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(findFiles(p));
    else if (TEST_FILE.test(e.name)) out.push(p);
  }
  return out.sort();
}

function parseFile(file) {
  SRC = fs.readFileSync(file, 'utf8');
  return { program: { body: parseProgram(tokenize(SRC)) } };
}

// ---------- a small reader for test files ----------
// Understands the parts of JavaScript / TypeScript that tests use: calls, chains like
// page.locator('x').click(), await, strings, regular expressions, objects and functions.
// Anything else (if, for, maths, etc.) is kept as plain code text.

const PUNCS = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=',
  '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=',
  '%=', '&=', '|=', '^=', '**', '<<', '>>'];
const BEFORE_REGEX = ['return', 'typeof', 'await', 'case', 'do', 'else', 'in', 'of', 'new',
  'delete', 'void', 'throw', 'yield'];
const ESCAPES = { n: '\n', t: '\t', r: '', '\n': '' };
const unescape1 = (c) => (c in ESCAPES ? ESCAPES[c] : c || '');
const isIdStart = (c) => /[A-Za-z_$#\u0080-\uffff]/.test(c);
const isId = (c) => /[\w$\u0080-\uffff]/.test(c);

function skipQuote(src, j) {
  const q = src[j++];
  while (j < src.length && src[j] !== q) {
    if (src[j] === '\\') j += 2;
    else if (q === '`' && src[j] === '$' && src[j + 1] === '{') j = skipBraces(src, j + 1);
    else j++;
  }
  return j + 1;
}

function skipBraces(src, j) {
  let depth = 0;
  while (j < src.length) {
    const c = src[j];
    if (c === '"' || c === "'" || c === '`') { j = skipQuote(src, j); continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j + 1;
    j++;
  }
  return j;
}

function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0, nl = false;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { nl = true; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      const end = e < 0 ? n : e + 2;
      if (src.slice(i, end).includes('\n')) nl = true;
      i = end; continue;
    }
    const start = i;
    const prev = toks[toks.length - 1];
    let tok;
    if (c === '"' || c === "'") {
      let j = i + 1, value = '';
      while (j < n && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') { value += unescape1(src[j + 1]); j += 2; } else value += src[j++];
      }
      i = j + 1; tok = { t: 'str', value };
    } else if (c === '`') {
      let j = i + 1, value = '', exprs = false;
      while (j < n && src[j] !== '`') {
        if (src[j] === '\\') { value += unescape1(src[j + 1]); j += 2; }
        else if (src[j] === '$' && src[j + 1] === '{') { exprs = true; j = skipBraces(src, j + 1); }
        else value += src[j++];
      }
      i = j + 1; tok = { t: 'tpl', value, exprs };
    } else if (c === '/' && (!prev ||
        (prev.t === 'punc' && ![')', ']', '}'].includes(prev.v)) ||
        (prev.t === 'name' && BEFORE_REGEX.includes(prev.v)))) {
      let j = i + 1, inClass = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) break;
        j++;
      }
      const pattern = src.slice(i + 1, j);
      j++;
      while (j < n && isId(src[j])) j++;
      i = j; tok = { t: 'regex', pattern };
    } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
      const m = /0[xXbBoO][\da-fA-F_]+n?|(\d[\d_]*\.?[\d_]*|\.\d[\d_]*)([eE][+-]?\d+)?n?/y;
      m.lastIndex = i; m.exec(src);
      const text = src.slice(i, m.lastIndex || i + 1);
      i = m.lastIndex || i + 1; tok = { t: 'num', value: Number(text.replace(/[_n]/g, '')) };
    } else if (isIdStart(c)) {
      let j = i + 1;
      while (j < n && isId(src[j])) j++;
      tok = { t: 'name', v: src.slice(i, j) }; i = j;
    } else {
      const v = PUNCS.find((pu) => src.startsWith(pu, i)) || c;
      i += v.length; tok = { t: 'punc', v };
    }
    tok.start = start; tok.end = Math.min(i, n); tok.nl = nl; nl = false;
    toks.push(tok);
  }
  return toks;
}

const STATEMENT_WORDS = ['if', 'for', 'while', 'do', 'try', 'switch', 'return', 'throw', 'import',
  'export', 'class', 'type', 'interface', 'break', 'continue', 'declare', 'enum', 'function'];
const NOT_A_NEW_STATEMENT = ['else', 'catch', 'finally', 'in', 'of', 'instanceof', 'as'];

function parseProgram(toks) {
  let p = 0;
  const tk = (k = 0) => toks[p + k];
  const isP = (t, v) => t && t.t === 'punc' && t.v === v;

  function skipBalanced() {
    let depth = 0;
    do {
      const t = toks[p++];
      if (t.t === 'punc') {
        if ('([{'.includes(t.v)) depth++;
        else if (')]}'.includes(t.v)) depth--;
      }
    } while (p < toks.length && depth > 0);
  }

  function statements(stopAtBrace) {
    const body = [];
    while (p < toks.length) {
      if (stopAtBrace && isP(tk(), '}')) break;
      if (isP(tk(), ';')) { p++; continue; }
      body.push(statement());
    }
    return body;
  }

  function atEnd() {
    const t = tk();
    if (!t || isP(t, '}') || t.nl) return true;
    if (isP(t, ';')) { p++; return true; }
    return false;
  }

  function statement() {
    const save = p;
    const first = tk();
    if (first.t === 'name' && ['const', 'let', 'var'].includes(first.v)) {
      p++;
      if (tk() && tk().t === 'name') p++; else if (tk()) skipBalanced();
      if (isP(tk(), ':')) {
        while (tk() && !isP(tk(), '=') && !isP(tk(), ';') && !tk().nl) {
          if ('([{'.includes(tk().v) && tk().t === 'punc') skipBalanced(); else p++;
        }
      }
      if (isP(tk(), '=')) {
        p++;
        const init = expression();
        if (init && atEnd()) return { type: 'VariableDeclaration', declarations: [{ init }], start: first.start, end: init.end };
      }
      const r = raw(save);
      return { type: 'VariableDeclaration', declarations: [{ init: null }], start: r.start, end: r.end };
    }
    if (first.t === 'name' && STATEMENT_WORDS.includes(first.v)) return raw(save);
    const e = expression();
    if (e && atEnd()) return { type: 'ExpressionStatement', expression: e, start: e.start, end: e.end };
    return raw(save);
  }

  function raw(save) {
    p = save;
    let depth = 0;
    const start = toks[p].start;
    let end = start;
    while (p < toks.length) {
      const t = tk();
      const before = toks[p - 1];
      if (p > save && depth === 0 && t.nl && t.t === 'name' && !NOT_A_NEW_STATEMENT.includes(t.v) &&
          !(before.t === 'punc' && !['}', ')', ']'].includes(before.v))) break;
      if (t.t === 'punc') {
        if ('([{'.includes(t.v)) depth++;
        else if (')]}'.includes(t.v)) { if (depth === 0) break; depth--; }
        else if (t.v === ';' && depth === 0) { end = t.end; p++; break; }
      }
      end = t.end; p++;
    }
    if (p === save) { end = toks[p].end; p++; }
    return { type: 'Other', start, end };
  }

  function expression() {
    const t = tk();
    if (!t) return null;
    if (t.t === 'name' && t.v === 'await') {
      p++;
      const arg = expression();
      return arg && { type: 'AwaitExpression', argument: arg, start: t.start, end: arg.end };
    }
    let e = primary();
    if (!e) return null;
    for (;;) {
      const t2 = tk();
      if (!t2 || t2.t !== 'punc') break;
      if (t2.v === '.' || t2.v === '?.') {
        const nx = tk(1);
        if (t2.v === '?.' && (isP(nx, '(') || isP(nx, '['))) { p++; continue; }
        if (!nx || nx.t !== 'name') return null;
        p += 2;
        e = { type: 'MemberExpression', object: e, property: { type: 'Identifier', name: nx.v }, computed: false, start: e.start, end: nx.end };
      } else if (t2.v === '(') {
        p++;
        const args = list(')');
        if (!args) return null;
        e = { type: 'CallExpression', callee: e, arguments: args, start: e.start, end: toks[p - 1].end };
      } else if (t2.v === '[') {
        skipBalanced();
        e = { type: 'MemberExpression', object: e, property: {}, computed: true, start: e.start, end: toks[p - 1].end };
      } else if (t2.v === '!' && !t2.nl) {
        p++;
      } else break;
    }
    return e;
  }

  // Reads arguments (or object values) up to the closing bracket.
  function list(close) {
    const items = [];
    for (;;) {
      if (!tk()) return null;
      if (isP(tk(), close)) { p++; return items; }
      items.push(item(close));
      if (isP(tk(), ',')) p++;
      else if (!isP(tk(), close)) return null;
    }
  }

  function item(close) {
    const save = p;
    const e = expression();
    if (e && (isP(tk(), ',') || isP(tk(), close))) return e;
    p = save;
    let depth = 0;
    const start = tk().start;
    while (tk()) {
      const t = tk();
      if (t.t === 'punc') {
        if (depth === 0 && (t.v === ',' || t.v === close)) break;
        if ('([{'.includes(t.v)) depth++;
        else if (')]}'.includes(t.v)) depth--;
      }
      p++;
    }
    return { type: 'Other', start, end: toks[p - 1].end };
  }

  function isArrowAhead() {
    if (tk() && tk().t === 'name' && isP(tk(1), '=>')) return true;
    if (!isP(tk(), '(')) return false;
    const save = p;
    skipBalanced();
    const yes = isP(tk(), '=>') || isP(tk(), ':');
    p = save;
    return yes;
  }

  function func() {
    const start = tk().start;
    if (tk().v === 'async') p++;
    let kind = 'ArrowFunctionExpression';
    if (tk() && tk().t === 'name' && tk().v === 'function') {
      kind = 'FunctionExpression';
      p++;
      if (isP(tk(), '*')) p++;
      if (tk() && tk().t === 'name') p++;
    }
    if (tk() && tk().t === 'name') p++; else if (isP(tk(), '(')) skipBalanced(); else return null;
    if (isP(tk(), ':')) {
      while (tk() && !isP(tk(), '=>') && !isP(tk(), '{')) p++;
    }
    if (isP(tk(), '=>')) p++;
    if (isP(tk(), '{')) {
      p++;
      const body = statements(true);
      const close = tk();
      p++;
      return { type: kind, body: { type: 'BlockStatement', body }, start, end: close ? close.end : start };
    }
    const body = expression();
    return body && { type: kind, body, start, end: body.end };
  }

  function primary() {
    const t = tk();
    if (t.t === 'name') {
      if (t.v === 'function' || (t.v === 'async' && tk(1) &&
          ((tk(1).t === 'name' && (tk(1).v === 'function' || isP(tk(2), '=>'))) || isP(tk(1), '(')))) {
        return func();
      }
      if (isArrowAhead()) return func();
      if (t.v === 'new') return null;
      p++;
      return { type: 'Identifier', name: t.v, start: t.start, end: t.end };
    }
    if (t.t === 'str') { p++; return { type: 'StringLiteral', value: t.value, start: t.start, end: t.end }; }
    if (t.t === 'num') { p++; return { type: 'NumericLiteral', value: t.value, start: t.start, end: t.end }; }
    if (t.t === 'regex') { p++; return { type: 'RegExpLiteral', pattern: t.pattern, start: t.start, end: t.end }; }
    if (t.t === 'tpl') {
      p++;
      return { type: 'TemplateLiteral', expressions: t.exprs ? [null] : [], quasis: [{ value: { cooked: t.value } }], start: t.start, end: t.end };
    }
    if (isP(t, '(')) {
      if (isArrowAhead()) return func();
      skipBalanced();
      return { type: 'Other', start: t.start, end: toks[p - 1].end };
    }
    if (isP(t, '[')) {
      skipBalanced();
      return { type: 'Other', start: t.start, end: toks[p - 1].end };
    }
    if (isP(t, '{')) {
      p++;
      const properties = [];
      while (tk() && !isP(tk(), '}')) {
        const k = tk();
        if ((k.t === 'name' || k.t === 'str') && isP(tk(1), ':')) {
          p += 2;
          properties.push({ key: { name: k.v, value: k.value }, value: item('}') });
        } else {
          let depth = 0;
          while (tk() && !(depth === 0 && (isP(tk(), ',') || isP(tk(), '}')))) {
            if (tk().t === 'punc' && '([{'.includes(tk().v)) depth++;
            else if (tk().t === 'punc' && ')]}'.includes(tk().v)) depth--;
            p++;
          }
        }
        if (isP(tk(), ',')) p++;
      }
      p++;
      return { type: 'ObjectExpression', properties, start: t.start, end: toks[p - 1].end };
    }
    return null;
  }

  return statements(false);
}

// ---------- small helpers ----------

function memberPath(n) {
  if (n.type === 'Identifier') return [n.name];
  if (n.type === 'MemberExpression' && !n.computed) {
    const o = memberPath(n.object);
    return o && [...o, n.property.name];
  }
  return null;
}

function argText(n) {
  if (!n) return '';
  switch (n.type) {
    case 'StringLiteral': return n.value;
    case 'NumericLiteral': return String(n.value);
    case 'RegExpLiteral': return `/${n.pattern}/`;
    case 'TemplateLiteral':
      if (!n.expressions.length) return n.quasis[0].value.cooked;
  }
  return SRC.slice(n.start, n.end);
}

// Strings keep quotes so they read as text; code (like LOGINS.staff.name) is shown as written.
function valueText(n) {
  if (!n) return '';
  return n.type === 'StringLiteral' || (n.type === 'TemplateLiteral' && !n.expressions.length)
    ? `'${argText(n)}'`
    : argText(n);
}

function words(name) {
  const s = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function short(s, max = 80) {
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function esc(s) {
  return s.replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;');
}

// Breaks a call like page.locator('x').first().click() into its parts, first part first.
function chainOf(n) {
  const links = [];
  for (;;) {
    if (n.type === 'CallExpression') {
      const c = n.callee;
      if (c.type === 'MemberExpression') {
        links.unshift({ name: c.property.name || '?', args: n.arguments });
        n = c.object;
      } else {
        links.unshift({ name: c.type === 'Identifier' ? c.name : '?', args: n.arguments });
        return links;
      }
    } else if (n.type === 'MemberExpression') {
      links.unshift({ name: n.property.name || '?', args: null });
      n = n.object;
    } else {
      links.unshift({ name: n.type === 'Identifier' ? n.name : '?', args: null });
      return links;
    }
  }
}

// ---------- describing what is on the page ----------

function describeSelector(sel) {
  let m = sel.match(/\[name=["']?([\w-]+)/);
  if (m) return `${m[1]} box`;
  m = sel.match(/^#([\w-]+)$/);
  if (m) return m[1];
  return sel;
}

function roleName(opts) {
  if (!opts || opts.type !== 'ObjectExpression') return null;
  const p = opts.properties.find((p) => p.key && (p.key.name === 'name' || p.key.value === 'name'));
  return p ? argText(p.value) : null;
}

function describeLocator(links) {
  const parts = [];
  for (const l of links) {
    if (!l.args) continue;
    const a0 = argText(l.args[0]);
    switch (l.name) {
      case 'locator': parts.push(describeSelector(a0)); break;
      case 'getByRole': {
        const name = roleName(l.args[1]);
        parts.push(name ? `'${name}' ${a0}` : a0);
        break;
      }
      case 'getByText': case 'getByLabel': case 'getByPlaceholder':
      case 'getByTitle': case 'getByAltText':
        parts.push(`'${a0}'`); break;
      case 'getByTestId': parts.push(`'${a0}' item`); break;
    }
  }
  if (parts.length) return parts.reverse().join(' in ');
  const root = links[0].name;
  return root === 'page' ? 'the page' : root;
}

function describeTarget(n) {
  if (!n) return 'the value';
  if (n.type === 'Identifier') return n.name === 'page' ? 'the page' : n.name;
  if (n.type === 'CallExpression' || n.type === 'MemberExpression') return describeLocator(chainOf(n));
  return argText(n);
}

function urlText(n) {
  if (n && n.type === 'RegExpLiteral') {
    let p = n.pattern;
    const start = p.startsWith('^'), end = p.endsWith('$');
    p = p.replace(/^\^/, '').replace(/\$$/, '').replace(/\\(.)/g, '$1');
    if (start && end) return `is ${p}`;
    if (end) return `ends with ${p}`;
    if (start) return `starts with ${p}`;
    return `contains ${p}`;
  }
  return `is ${argText(n)}`;
}

// ---------- turning one line of a test into a box ----------

const STATES = {
  toBeVisible: ['is shown', 'is not shown'],
  toBeHidden: ['is hidden', 'is shown'],
  toBeEnabled: ['can be used', 'cannot be used'],
  toBeDisabled: ['cannot be used', 'can be used'],
  toBeChecked: ['is ticked', 'is not ticked'],
  toBeEditable: ['can be typed in', 'cannot be typed in'],
  toBeFocused: ['is selected', 'is not selected'],
  toBeEmpty: ['is empty', 'is not empty'],
  toBeAttached: ['is on the page', 'is not on the page'],
};

function checkText(target, matcher, args, neg) {
  const a = (args || []).map(argText);
  if (STATES[matcher]) return cap(`${target} ${STATES[matcher][neg ? 1 : 0]}?`);
  let s;
  switch (matcher) {
    case 'toHaveURL': s = `Page address ${urlText(args[0])}?`; break;
    case 'toHaveTitle': s = `Page title ${urlText(args[0])}?`; break;
    case 'toContainText': s = `${target} contains ${valueText(args[0])}?`; break;
    case 'toHaveText': s = `${target} says ${valueText(args[0])}?`; break;
    case 'toHaveValue': s = `${target} holds ${valueText(args[0])}?`; break;
    case 'toHaveCount':
      if (a[0] === '0') return neg ? cap(`${target} is on the page?`) : cap(`No ${target} on the page?`);
      s = `${target} appears ${a[0]} times?`; break;
    case 'toHaveAttribute': s = `${target} has ${a[0]}${a[1] ? ` = '${a[1]}'` : ''}?`; break;
    default: s = `${target} should ${words(matcher.replace(/^to/, '')).toLowerCase()} ${a.join(', ')}`.trim() + '?';
  }
  return cap(neg ? `NOT: ${s}` : s);
}

function actionText(method, target, args) {
  const a = (args || []).map(argText);
  switch (method) {
    case 'goto': return a[0] === '/' ? 'Open the home page' : `Open ${a[0]}`;
    case 'click': return `Click ${target}`;
    case 'dblclick': return `Double-click ${target}`;
    case 'fill': case 'type': case 'pressSequentially':
      return `Type ${valueText(args[0])} into ${target}`;
    case 'clear': return `Clear ${target}`;
    case 'press': return target === 'the page' ? `Press ${a[0]}` : `Press ${a[0]} in ${target}`;
    case 'check': return `Tick ${target}`;
    case 'uncheck': return `Untick ${target}`;
    case 'selectOption': return `Choose ${valueText(args[0])} in ${target}`;
    case 'hover': return `Point at ${target}`;
    case 'setInputFiles': return `Attach ${a[0]} to ${target}`;
    case 'waitForTimeout': return `Wait ${Number(a[0]) / 1000} seconds`;
    case 'waitForURL': return `Wait until page address ${urlText(args[0])}`;
    case 'waitForLoadState': return 'Wait for the page to finish loading';
    case 'waitFor': return `Wait for ${target}`;
    case 'reload': return 'Reload the page';
    case 'goBack': return 'Go back';
    case 'goForward': return 'Go forward';
    case 'screenshot': return 'Take a screenshot';
  }
  return `${words(method)} ${target === 'the page' ? '' : target}`.trim();
}

function stepFor(expr) {
  if (expr.type === 'AwaitExpression') expr = expr.argument;
  if (expr.type !== 'CallExpression') return { kind: 'act', text: short(SRC.slice(expr.start, expr.end)) };

  const links = chainOf(expr);
  const root = links[0];

  // expect(...).matcher(...)  /  expect.soft(...).matcher(...)
  if (root.name === 'expect') {
    let subject = root.args && root.args[0];
    let rest = links.slice(1);
    if (!root.args && rest[0] && rest[0].name === 'soft') { subject = rest[0].args[0]; rest = rest.slice(1); }
    const neg = rest.some((l) => l.name === 'not');
    const matcher = [...rest].reverse().find((l) => l.args) || { name: '?', args: [] };
    return { kind: 'chk', text: checkText(describeTarget(subject), matcher.name, matcher.args, neg) };
  }

  // test.step('name', ...)
  if (root.name === 'test' && links[1] && links[1].name === 'step') {
    return { kind: 'act', text: argText(links[1].args[0]) };
  }

  // a plain function call, e.g. logIn(page, 'staff')
  if (links.length === 1) {
    const args = (root.args || []).map(argText);
    if (HELPERS[root.name]) return { kind: 'act', text: HELPERS[root.name](args) };
    const extra = args.filter((x) => x !== 'page');
    return { kind: 'act', text: words(root.name) + (extra.length ? ` (${extra.join(', ')})` : '') };
  }

  // page.something(...).method(...)
  const last = links[links.length - 1];
  return { kind: 'act', text: actionText(last.name, describeLocator(links.slice(0, -1)), last.args) };
}

function stepsOf(stmts) {
  const steps = [];
  for (const s of stmts) {
    if (s.type === 'ExpressionStatement') steps.push(stepFor(s.expression));
    else if (s.type === 'VariableDeclaration') {
      const init = s.declarations[0] && s.declarations[0].init;
      if (init && init.type === 'AwaitExpression') steps.push(stepFor(init));
    } else {
      steps.push({ kind: 'act', text: short(SRC.slice(s.start, s.end)) });
    }
  }
  return steps;
}

// ---------- finding describe blocks and tests ----------

const TEST_EXTRAS = ['only', 'skip', 'fixme', 'fail', 'slow'];

function collect(stmts) {
  const items = [];
  for (const s of stmts) {
    if (s.type !== 'ExpressionStatement' || s.expression.type !== 'CallExpression') continue;
    const call = s.expression;
    const p = memberPath(call.callee);
    if (!p) continue;
    const fn = [...call.arguments].reverse().find((a) => /Function/.test(a.type));
    if (!fn || fn.body.type !== 'BlockStatement') continue;
    const title = argText(call.arguments[0]);

    const isDescribe = (p[0] === 'test' && p[1] === 'describe') || p[0] === 'describe';
    const isTest = ((p[0] === 'test' || p[0] === 'it') && p.length === 1) ||
                   ((p[0] === 'test' || p[0] === 'it') && TEST_EXTRAS.includes(p[1]));

    if (isDescribe) items.push({ kind: 'group', title, children: collect(fn.body.body) });
    else if (isTest) items.push({ kind: 'test', title, steps: stepsOf(fn.body.body) });
  }
  return items;
}

// ---------- writing the Mermaid text ----------

// Each describe block becomes a heading, with one diagram of its tests under it.
// Long tests wrap onto a new row after this many shapes (Start and Pass included).
const STEPS_PER_ROW = 6;

function renderTest(t, out, styles, n) {
  const id = `T${n}`;
  const shapes = [`${id}_s((Start))`];
  t.steps.forEach((st, i) => {
    const text = esc(st.text);
    shapes.push(st.kind === 'chk' ? `${id}_${i}(["${text}"]):::chk` : `${id}_${i}["${text}"]:::act`);
  });
  shapes.push(`${id}_e((Pass))`);

  out.push(`subgraph ${id}["${esc(t.title)}"]`);
  if (shapes.length <= STEPS_PER_ROW) {
    out.push('direction LR', shapes.join(' --> '));
  } else {
    // Each row holds STEPS_PER_ROW shapes (Start and Pass count as shapes).
    // A row that continues below ends with an elbow arrow.
    out.push('direction TB');
    const rowIds = [];
    for (let i = 0, r = 0; i < shapes.length; i += STEPS_PER_ROW, r++) {
      const row = shapes.slice(i, i + STEPS_PER_ROW);
      if (i + STEPS_PER_ROW < shapes.length) row.push(`${id}_turn${r}(("↴")):::turn`);
      const rid = `${id}_r${r}`;
      out.push(`subgraph ${rid}[" "]`, 'direction LR', row.join(' --> '), 'end');
      styles.push(`style ${rid} fill:none,stroke:none`);
      rowIds.push(rid);
    }
    out.push(rowIds.join(' ~~~ '));
  }
  out.push('end');
  styles.push(`style ${id} ${STYLE.test}`);
  return id;
}

function renderDiagram(tests) {
  const out = ['```mermaid', 'flowchart TB', `classDef act ${STYLE.action}`, `classDef chk ${STYLE.check}`,
    `classDef turn ${STYLE.turn}`];
  const styles = [];
  const ids = tests.map((t, i) => renderTest(t, out, styles, i + 1));
  if (ids.length > 1) out.push(ids.join(' ~~~ '));
  out.push(...styles, '```');
  return out.join('\n');
}

function renderGroup(g, level, out, toc) {
  toc.push({ level, title: g.title });
  out.push(`${'#'.repeat(Math.min(level, 6))} ${g.title}`, '');
  const tests = g.children.filter((c) => c.kind === 'test');
  if (tests.length) out.push(renderDiagram(tests), '');
  for (const c of g.children) if (c.kind === 'group') renderGroup(c, level + 1, out, toc);
}

// Makes heading links the way GitHub and VS Code do: lower case, punctuation removed,
// spaces turned into dashes, and -1, -2 ... added when the same heading appears again.
function makeLinker() {
  const seen = {};
  return (text) => {
    const base = text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    if (base in seen) return `${base}-${++seen[base]}`;
    seen[base] = 0;
    return base;
  };
}

function renderContents(toc) {
  const link = makeLinker();
  link('Contents');
  const lines = toc.map((e) =>
    `${'  '.repeat(e.level - 2)}- [${e.title.replace(/([[\]])/g, '\\$1')}](#${link(e.title)})`);
  return ['## Contents', '', ...lines, ''];
}

function main() {
  const folder = process.argv[2] || '.';
  const outFile = process.argv[3] || 'test-diagrams.md';
  const files = findFiles(folder);
  if (!files.length) { console.error(`No test files found in ${folder}`); process.exit(1); }

  const groups = [];
  for (const file of files) {
    let items;
    try { items = collect(parseFile(file).program.body); }
    catch (e) { console.error(`Skipped ${file}: ${e.message}`); continue; }
    const loose = items.filter((i) => i.kind === 'test');
    groups.push(...items.filter((i) => i.kind === 'group'));
    if (loose.length) groups.push({ kind: 'group', title: path.relative(folder, file), children: loose });
  }

  const out = [];
  const toc = [];
  for (const g of groups) renderGroup(g, 2, out, toc);
  fs.writeFileSync(outFile, [...renderContents(toc), ...out].join('\n'));
  console.log(`Wrote ${outFile} from ${files.length} file(s), ${groups.length} group(s).`);
}

main();
