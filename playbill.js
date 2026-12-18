#!/usr/bin/env node
// Turns Playwright test files into Mermaid diagrams in one Markdown file.
// Each test.describe becomes a heading, each test a heading with its own diagram under it,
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

// Colors. Every color is set here, text included, so diagrams look the same in light and dark mode
// (a dark theme would otherwise turn group titles and arrows light gray on these light boxes).
const STYLE = {
  action: 'fill:#EEEDFE,stroke:#534AB7,color:#3C3489',
  check: 'fill:#E1F5EE,stroke:#0F6E56,color:#085041',
  ends: 'fill:#FFFFFF,stroke:#534AB7,color:#333333',
  test: 'fill:#F1F1EF,stroke:#C8C8C8,color:#333333',
  loop: 'fill:#FFF8E6,stroke:#BA7517,stroke-dasharray:5 4,color:#633806',
  branch: 'fill:#FFFFFF,stroke:#888780,stroke-dasharray:5 4,color:#333333',
  arrow: 'stroke:#555555,color:#333333',
  turn: 'fill:#FFFFFF,stroke:#C8C8C8,font-size:30px,font-weight:bold,color:#333333,-webkit-text-stroke:1.5px #333333',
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
// page.locator('x').click(), await, strings, regular expressions, objects, functions,
// and the loops (for, while) and ifs around them. Anything else (maths etc.) is kept as plain code text.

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
      // parts alternate: text, { code }, text, { code }, ... text
      let j = i + 1, text = '';
      const parts = [];
      while (j < n && src[j] !== '`') {
        if (src[j] === '\\') { text += unescape1(src[j + 1]); j += 2; }
        else if (src[j] === '$' && src[j + 1] === '{') {
          const e = skipBraces(src, j + 1);
          parts.push(text, { code: src.slice(j + 2, e - 1) });
          text = ''; j = e;
        } else text += src[j++];
      }
      parts.push(text);
      i = j + 1; tok = { t: 'tpl', parts };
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
// A line starting with one of these can begin a new statement; a line starting with any
// other symbol (? : . && + ...) carries on the line before it.
const STARTS_A_STATEMENT = ['{', '}', '(', '[', '!', ';', '++', '--', '...', '@'];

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
    if (!t || isP(t, '}')) return true;
    if (t.nl) return t.t !== 'punc' || STARTS_A_STATEMENT.includes(t.v);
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
    if (first.t === 'name' && (first.v === 'for' || first.v === 'while')) {
      p++;
      if (tk() && tk().v === 'await') p++;
      const header = parens();
      if (header === null) return raw(save);
      const body = block();
      return { type: 'Loop', keyword: first.v, header, body, start: first.start, end: toks[p - 1].end };
    }
    if (first.t === 'name' && first.v === 'if') {
      p++;
      const test = parens();
      if (test === null) return raw(save);
      const consequent = block();
      let alternate = [];
      if (tk() && tk().t === 'name' && tk().v === 'else') {
        p++;
        alternate = tk() && tk().t === 'name' && tk().v === 'if' ? [statement()] : block();
      }
      return { type: 'If', test, consequent, alternate, start: first.start, end: toks[p - 1].end };
    }
    if (first.t === 'name' && STATEMENT_WORDS.includes(first.v)) return raw(save);
    const e = expression();
    if (e && atEnd()) return { type: 'ExpressionStatement', expression: e, start: e.start, end: e.end };
    return raw(save);
  }

  // Reads ( ... ) and gives back the code between the brackets.
  function parens() {
    if (!isP(tk(), '(')) return null;
    const open = tk();
    skipBalanced();
    return SRC.slice(open.end, toks[p - 1].start).trim();
  }

  // Reads { ... } or a single statement, the body of a loop or an if.
  function block() {
    if (!tk()) return [];
    if (!isP(tk(), '{')) return [statement()];
    p++;
    const body = statements(true);
    p++;
    return body;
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
      return { type: 'TemplateLiteral', parts: t.parts, expressions: t.parts.filter((x) => typeof x !== 'string'), start: t.start, end: t.end };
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
    case 'TemplateLiteral': return templateText(n.parts);
  }
  return SRC.slice(n.start, n.end);
}

// Strings keep quotes so they read as text; code (like LOGINS.staff.name) is shown as written.
function valueText(n) {
  if (!n) return '';
  return n.type === 'StringLiteral' || n.type === 'TemplateLiteral'
    ? `'${argText(n)}'`
    : argText(n);
}

// Text written with backticks: each ${...} becomes a readable placeholder in { }.
function templateText(parts) {
  return parts.map((x) => (typeof x === 'string' ? x : placeholder(x.code)))
    .join('').replace(/\s+/g, ' ').trim();
}

function placeholder(code) {
  code = code.trim();
  let m = code.match(/^([\w$.]+)\.length$/);
  if (m) return `{number of ${m[1]}}`;
  // cond ? 'some text' : 'other text'
  m = code.match(/^([^?]+?)\s*\?\s*(['"`])(.*?)\2\s*:\s*(['"`])(.*?)\4$/);
  if (m) {
    const [, cond, , yes, , no] = m;
    const lead = /^\s/.test(yes || no) ? ' ' : '';
    if (yes.trim() && !no.trim()) return `${lead}(${yes.trim()}, if ${plainCode(cond)})`;
    if (!yes.trim() && no.trim()) return `${lead}(${no.trim()}, unless ${plainCode(cond)})`;
    return `${lead}{${yes.trim()} or ${no.trim()}}`;
  }
  return `{${code}}`;
}

// Makes a condition read more like words: !a && b.length  ->  not a and any b
function plainCode(code) {
  return code
    .replace(/!\s*([\w$.]+)\.length\b/g, 'no $1')
    .replace(/\b([\w$.]+)\.length\b(?!\s*[<>=!])/g, 'any $1')
    .replace(/!==?/g, ' is not ')
    .replace(/===?/g, ' is ')
    .replace(/<=/g, ' is at most ')
    .replace(/>=/g, ' is at least ')
    .replace(/!(?!=)/g, 'not ')
    .replace(/&&/g, ' and ')
    .replace(/\|\|/g, ' or ')
    .replace(/\s+/g, ' ')
    .trim();
}

// The words on a loop's back arrow: "next student", or "again".
function againText(keyword, header) {
  const m = keyword === 'for' && header.match(/^(?:const|let|var)\s+([\s\S]+?)\s+(?:of|in)\s+([\s\S]+)$/);
  if (!m) return 'again';
  let item = m[1];
  if (/\.entries\(\)$/.test(m[2]) && /^\[/.test(item)) item = item.replace(/^\[\s*[^,]*,\s*/, '');
  return `next ${item.replace(/^[[{]\s*|\s*[\]}]$/g, '')}`;
}

// The opposite of a condition, written as code: a -> !a, a === b -> a !== b, ...
function negateCode(code) {
  code = code.trim();
  let m = code.match(/^!\s*([\w$.]+)$/);
  if (m) return m[1];
  if (/^[\w$.]+$/.test(code)) return `!${code}`;
  if (!/&&|\|\||\?/.test(code)) {
    const flip = { '===': '!==', '!==': '===', '==': '!=', '!=': '==', '>=': '<', '<=': '>', '>': '<=', '<': '>=' };
    m = code.match(/^([\s\S]+?)\s*(===|!==|==|!=|>=|<=|>|<)\s*([\s\S]+)$/);
    if (m) return `${m[1]} ${flip[m[2]]} ${m[3]}`;
  }
  return `!(${code})`;
}

// for (...) / while (...)  ->  "For each student in students", "Repeat 3 times", ...
function loopText(keyword, header) {
  if (keyword === 'while') return `Repeat while ${plainCode(header)}`;
  let m = header.match(/^(?:const|let|var)\s+([\s\S]+?)\s+(of|in)\s+([\s\S]+)$/);
  if (m) {
    let [, item, , list] = m;
    if (/\.entries\(\)$/.test(list) && /^\[/.test(item)) {
      list = list.replace(/\.entries\(\)$/, '');
      item = item.replace(/^\[\s*[^,]*,\s*/, '').replace(/\]$/, '');
    }
    item = item.replace(/^[[{]\s*|\s*[\]}]$/g, '');
    list = list.replace(/^\[\s*([\s\S]*?),?\s*\]$/, '$1');
    return `For each ${item} in ${list}`;
  }
  const [init = '', cond = '', step = ''] = header.split(';').map((x) => x.trim());
  m = init.match(/^(?:let|var|const)?\s*([\w$]+)\s*=\s*([\s\S]+)$/);
  if (m) {
    const [, v, from] = m;
    const up = new RegExp(`^(\\+\\+${v}|${v}\\+\\+|${v}\\s*\\+=\\s*1)$`).test(step);
    const down = new RegExp(`^(--${v}|${v}--|${v}\\s*-=\\s*1)$`).test(step);
    const c = cond.match(new RegExp(`^${v}\\s*(<=?|>=?)\\s*([\\s\\S]+)$`));
    if (c) {
      const [, op, to] = c;
      if (up && op === '<' && from === '0') return `Repeat ${to} times`;
      if (up && op === '<=' && from === '1') return `Repeat ${to} times`;
      if (down && op === '>' && to === '0') return `Repeat ${from} times`;
      if (down && op === '>=' && to === '1') return `Repeat ${from} times`;
      const less = from.match(/^([\s\S]+?)\s*-\s*1$/);
      if (down && op === '>=' && to === '0' && less) return `Repeat ${less[1]} times`;
      if (up || down) return `For ${v} from ${from} to ${to}`;
    }
  }
  return `Repeat while ${plainCode(cond || header)}`;
}

function words(name) {
  const s = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function lower(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

function short(s, max = 80) {
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function esc(s) {
  return s.replace(/\s+/g, ' ').replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;')
    .replace(/`/g, '#96;');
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

const BOOKKEEPING = ['push', 'unshift', 'add', 'set', 'delete', 'splice', 'sort'];

function stepFor(expr) {
  if (expr.type === 'AwaitExpression') expr = expr.argument;
  if (expr.type !== 'CallExpression') return { kind: 'act', text: short(SRC.slice(expr.start, expr.end)) };

  const links = chainOf(expr);
  const root = links[0];
  const last = links[links.length - 1];

  // ids.push(await logLoad(...)) shows the awaited call; plain list and map updates show nothing
  if (links.length > 1 && root.name !== 'page' && BOOKKEEPING.includes(last.name)) {
    const awaited = (last.args || []).find((a) => a.type === 'AwaitExpression');
    return awaited ? stepFor(awaited) : null;
  }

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
  return { kind: 'act', text: actionText(last.name, describeLocator(links.slice(0, -1)), last.args) };
}

// Inside a loop or an if, lines that are only code (no step) are left out,
// and a loop or an if with no steps in it is left out too.
function stepsOf(stmts, inside = false) {
  const steps = [];
  for (const s of stmts) {
    if (s.type === 'ExpressionStatement') steps.push(stepFor(s.expression));
    else if (s.type === 'VariableDeclaration') {
      const init = s.declarations[0] && s.declarations[0].init;
      if (init && init.type === 'AwaitExpression') steps.push(stepFor(init));
    } else if (s.type === 'Loop') {
      const inner = stepsOf(s.body, true);
      if (inner.length) steps.push({ kind: 'loop', text: loopText(s.keyword, s.header), again: againText(s.keyword, s.header), steps: inner });
    } else if (s.type === 'If') {
      const yes = stepsOf(s.consequent, true);
      const no = stepsOf(s.alternate, true);
      const cond = `If ${plainCode(s.test)}`;
      const notCond = `If ${plainCode(negateCode(s.test))}`;
      if (yes.length) steps.push({ kind: 'if', text: cond, otherText: notCond, steps: yes, otherwise: no });
      else if (no.length) steps.push({ kind: 'if', text: notCond, steps: no, otherwise: [] });
    } else if (!inside) {
      steps.push({ kind: 'act', text: short(SRC.slice(s.start, s.end)) });
    }
  }
  return steps.filter(Boolean);
}

// ---------- finding describe blocks and tests ----------

const TEST_EXTRAS = ['only', 'skip', 'fixme', 'fail', 'slow'];

function collect(stmts) {
  const items = [];
  for (const s of stmts) {
    // tests made in a loop or an if: the loop or the if is noted after the title
    if (s.type === 'Loop') {
      const note = `(↻ ${lower(loopText(s.keyword, s.header))})`;
      items.push(...collect(s.body).map((c) => ({ ...c, title: `${c.title} ${note}` })));
      continue;
    }
    if (s.type === 'If') {
      const cond = plainCode(s.test);
      items.push(...collect(s.consequent).map((c) => ({ ...c, title: `${c.title} (if ${cond})` })));
      items.push(...collect(s.alternate).map((c) => ({ ...c, title: `${c.title} (unless ${cond})` })));
      continue;
    }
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

// Each describe block becomes a heading, and each test a heading with its own diagram.
// Long tests wrap onto a new row after this many shapes (Start and Pass included).
const STEPS_PER_ROW = 6;

// One shape for each step. `lines` draw it; arrows come in at `in` and leave from `out`.
// A loop or an if becomes a dashed box (a subgraph) holding its own steps.
function leaf(id, decl) { return { in: id, out: id, lines: [decl] }; }

function shapeFor(st, sid, styles) {
  const text = esc(st.text);
  if (st.kind === 'chk') return leaf(sid, `${sid}(["${text}"]):::chk`);
  if (st.kind === 'act') return leaf(sid, `${sid}["${text}"]:::act`);
  if (st.kind === 'loop') {
    // Arrows go straight to the first and from the last step inside, so the steps stay in order,
    // and one more arrow goes from the last step back to the first (or round to itself).
    const inner = shapesOf(st.steps, sid, styles);
    const first = inner[0], last = inner[inner.length - 1];
    styles.push(`style ${sid} ${STYLE.loop}`);
    return {
      in: first.in, out: last.out,
      lines: [`subgraph ${sid}["↻ ${esc(short(st.text, 70))}"]`, ...chainLines(sid, inner, styles),
        `${last.out} -->|"${esc(st.again)}"| ${first.in}`, 'end'],
    };
  }
  const lines = [];
  if (!st.otherwise.length) {
    lines.push(`subgraph ${sid}["${esc(short(st.text, 70))}"]`, ...chainLines(sid, shapesOf(st.steps, sid, styles), styles), 'end');
    styles.push(`style ${sid} ${STYLE.branch}`);
  } else {
    // If ... else ...: one lane for each way, each labelled with its condition
    lines.push(`subgraph ${sid}[" "]`, 'direction TB');
    for (const [lane, label, steps] of [['y', st.text, st.steps], ['n', st.otherText, st.otherwise]]) {
      const lid = `${sid}_${lane}`;
      lines.push(`subgraph ${lid}["${esc(short(label, 70))}"]`, ...chainLines(lid, shapesOf(steps, lid, styles), styles), 'end');
      styles.push(`style ${lid} ${STYLE.branch}`);
    }
    lines.push(`${sid}_y ~~~ ${sid}_n`, 'end');
    styles.push(`style ${sid} fill:none,stroke:none`);
  }
  return { in: sid, out: sid, lines };
}

function shapesOf(steps, id, styles) {
  return steps.map((st, i) => shapeFor(st, `${id}_${i}`, styles));
}

// Lines that draw shapes joined by arrows, wrapping onto new rows when there are many.
function chainLines(id, shapes, styles) {
  const join = (row) => [...row.flatMap((s) => s.lines),
    ...row.slice(1).map((s, i) => `${row[i].out} --> ${s.in}`)];
  if (shapes.length <= STEPS_PER_ROW) return ['direction LR', ...join(shapes)];
  // Each row holds STEPS_PER_ROW shapes. A row that continues below ends with an elbow arrow.
  const lines = ['direction TB'];
  const rowIds = [];
  for (let i = 0, r = 0; i < shapes.length; i += STEPS_PER_ROW, r++) {
    const row = shapes.slice(i, i + STEPS_PER_ROW);
    if (i + STEPS_PER_ROW < shapes.length) row.push(leaf(`${id}_turn${r}`, `${id}_turn${r}(("↴")):::turn`));
    const rid = `${id}_r${r}`;
    lines.push(`subgraph ${rid}[" "]`, 'direction LR', ...join(row), 'end');
    styles.push(`style ${rid} fill:none,stroke:none`);
    rowIds.push(rid);
  }
  lines.push(rowIds.join(' ~~~ '));
  return lines;
}

// One diagram for one test. The test's name is the heading above it.
function renderDiagram(t) {
  const out = ['```mermaid', '%%{init: {"theme": "default"}}%%', 'flowchart TB',
    `classDef act ${STYLE.action}`, `classDef chk ${STYLE.check}`, `classDef ends ${STYLE.ends}`,
    `classDef turn ${STYLE.turn}`];
  const styles = [];
  const id = 'T';
  // Start and Pass count as shapes
  const shapes = [leaf(`${id}_s`, `${id}_s((Start)):::ends`), ...shapesOf(t.steps, id, styles),
    leaf(`${id}_e`, `${id}_e((Pass)):::ends`)];
  out.push(`subgraph ${id}[" "]`, ...chainLines(id, shapes, styles), 'end');
  styles.push(`style ${id} ${STYLE.test}`);
  out.push(...styles, `linkStyle default ${STYLE.arrow}`, '```');
  return out.join('\n');
}

function heading(level, title, out, toc) {
  toc.push({ level, title });
  out.push(`${'#'.repeat(Math.min(level, 6))} ${title}`, '');
}

// A describe block is a heading; each test under it is a smaller heading with its diagram.
function renderItem(item, level, out, toc) {
  heading(level, item.title, out, toc);
  if (item.kind === 'test') out.push(renderDiagram(item), '');
  else for (const c of item.children) renderItem(c, level + 1, out, toc);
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

  const items = [];
  for (const file of files) {
    try { items.push(...collect(parseFile(file).program.body)); }
    catch (e) { console.error(`Skipped ${file}: ${e.message}`); continue; }
  }

  const out = [];
  const toc = [];
  for (const item of items) renderItem(item, 2, out, toc);
  fs.writeFileSync(outFile, [...renderContents(toc), ...out].join('\n'));
  console.log(`Wrote ${outFile} from ${files.length} file(s), ${out.filter((l) => l.startsWith('```mermaid')).length} diagram(s).`);
}

main();
