// TeX 公式 → 语法树 → 可求值的 JS 函数。
// 只支持演示需要的子集：四则运算、乘方、分式、根式、绝对值、常见初等函数。

const FUNCS = [
  'arcsin', 'arccos', 'arctan', 'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'sech', 'csch', 'coth',
  'ln', 'log', 'lg', 'exp', 'sqrt', 'abs', 'sgn', 'sign', 'floor', 'ceil',
];
const FUNC_SET = new Set(FUNCS);

// cases 条件里的比较运算；= 仍是普通符号，由 parseEquation / parseChain 处理
const CMP = { lt: '<', gt: '>', le: '<=', leq: '<=', ge: '>=', geq: '>=', ne: '!==', neq: '!==' };

const GREEK = {
  theta: 'theta', vartheta: 'theta', phi: 'phi', varphi: 'phi',
  alpha: 'alpha', beta: 'beta', gamma: 'gamma', lambda: 'lambda',
  mu: 'mu', omega: 'omega', rho: 'rho', sigma: 'sigma', tau: 'tau',
};
const GREEK_CHARS = {
  θ: 'theta', φ: 'phi', α: 'alpha', β: 'beta', γ: 'gamma', λ: 'lambda',
  μ: 'mu', ω: 'omega', ρ: 'rho', σ: 'sigma', τ: 'tau',
};

const SKIP_COMMANDS = new Set([
  ',', ';', ':', '!', ' ', 'quad', 'qquad', 'displaystyle', 'textstyle',
  'limits', 'nolimits', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr',
]);
const TEXT_COMMANDS = new Set(['operatorname', 'mathrm', 'text', 'mathit', 'mathbf', 'mathord']);

// 不带反斜杠的字母串里也认函数名（方便直接键入 sin(x)）
const BARE_NAMES = [...FUNCS, 'theta', 'phi', 'pi'].sort((a, b) => b.length - a.length);

export class TexError extends Error {}

export function tokenize(src) {
  const out = [];
  const push = (type, value) => out.push({ type, value });
  let i = 0;

  const pushLetters = (run) => {
    let p = 0;
    while (p < run.length) {
      const name = BARE_NAMES.find((n) => run.startsWith(n, p));
      if (name) {
        if (name === 'pi') push('const', 'pi');
        else if (FUNC_SET.has(name)) push('fn', name);
        else push('id', name);
        p += name.length;
      } else {
        const ch = run[p++];
        if (ch === 'e') push('const', 'e');
        else push('id', ch);
      }
    }
  };

  const skipSpace = () => { while (i < src.length && /\s/.test(src[i])) i++; };

  const readDelimiter = (side) => {

    skipSpace();
    let d = src[i];
    if (d === '\\') {
      let j = i + 1;
      if (/[a-zA-Z]/.test(src[j] || '')) { while (j < src.length && /[a-zA-Z]/.test(src[j])) j++; } else j = i + 2;
      d = src.slice(i, j);
      i = j;
    } else i++;
    if (d === '.') return;
    if (['(', '[', '\\{', '\\lbrace'].includes(d)) return push('sym', '(');
    if ([')', ']', '\\}', '\\rbrace'].includes(d)) return push('sym', ')');
    if (['|', '\\vert', '\\lvert', '\\rvert'].includes(d)) return push(side === 'left' ? 'absL' : 'absR', '|');
    throw new TexError(`不支持的定界符 ${d}`);
  };

  while (i < src.length) {
    const c = src[i];
    if (c === '\\' && src[i + 1] === '\\') { push('row', '\\\\'); i += 2; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      // 科学计数法：e/E 后必须紧跟可选符号和至少一位数字才并入数字。
      // 否则 e 仍按自然常数处理，例如 2e^{-x^2} 是 2·e^(−x²)。
      if (j < src.length && /[eE]/.test(src[j])) {
        let k = j + 1;
        if (k < src.length && /[+-]/.test(src[k])) k++;
        if (k < src.length && /[0-9]/.test(src[k])) {
          while (k < src.length && /[0-9]/.test(src[k])) k++;
          j = k;
        }
      }
      push('num', src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '\\') {
      let j = i + 1;
      if (/[a-zA-Z]/.test(src[j] || '')) { while (j < src.length && /[a-zA-Z]/.test(src[j])) j++; } else j = i + 2;
      const name = src.slice(i + 1, j);
      i = j;
      if (SKIP_COMMANDS.has(name)) continue;
      if (name === 'left' || name === 'mleft') { readDelimiter('left'); continue; }
      if (name === 'right' || name === 'mright') { readDelimiter('right'); continue; }
      if (name === 'lbrack') { push('sym', '['); continue; }
      if (name === 'rbrack') { push('sym', ']'); continue; }
      if (name === 'differentialD') { push('id', 'd'); continue; }
      if (name === 'lvert') { push('absL', '|'); continue; }
      if (name === 'rvert') { push('absR', '|'); continue; }
      if (name === 'vert' || name === 'mid') { push('sym', '|'); continue; }
      if (name === 'cdot' || name === 'times' || name === 'ast') { push('sym', '*'); continue; }
      if (name === 'div') { push('sym', '/'); continue; }
      if (name === 'leq') { push('cmp', '<='); continue; }
      if (name === 'geq') { push('cmp', '>='); continue; }
      if (name === 'neq') { push('cmp', '!=='); continue; }
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac') { push('frac', name); continue; }
      if (name === 'sqrt') { push('sqrt', name); continue; }
      if (name === 'pi') { push('const', 'pi'); continue; }
      if (name === 'exponentialE') { push('const', 'e'); continue; }
      if (name === '{' || name === 'lbrace') { push('sym', '('); continue; }
      if (name === '}' || name === 'rbrace') { push('sym', ')'); continue; }
      if (name === 'placeholder') throw new TexError('公式里还有没填的空位');
      if (TEXT_COMMANDS.has(name)) {
        skipSpace();
        if (src[i] !== '{') throw new TexError(`\\${name} 后面需要 {…}`);
        const end = src.indexOf('}', i);
        if (end < 0) throw new TexError('括号不匹配');
        const word = src.slice(i + 1, end).trim();
        i = end + 1;
        if (!/^[a-zA-Z]*$/.test(word)) throw new TexError(`无法识别 \\${name}{${word}}`);
        if (FUNC_SET.has(word)) { push('fn', word); continue; }
        pushLetters(word);
        continue;
      }
      if (name === 'sum' || name === 'int') { push(name, name); continue; }
      if (CMP[name]) { push('cmp', CMP[name]); continue; }
      if (name === 'begin' || name === 'end') {
        skipSpace();
        if (src[i] !== '{') throw new TexError(`\\${name} 后面需要 {cases}`);
        const end = src.indexOf('}', i);
        if (end < 0 || src.slice(i + 1, end).trim() !== 'cases') throw new TexError('只支持 cases 环境');
        i = end + 1;
        push(name === 'begin' ? 'casesStart' : 'casesEnd', 'cases');
        continue;
      }
      if (FUNC_SET.has(name)) { push('fn', name); continue; }
      if (GREEK[name]) { push('id', GREEK[name]); continue; }
      throw new TexError(`不支持的命令 \\${name}`);
    }
    if (/[a-zA-Z]/.test(c)) {
      let j = i;
      while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
      pushLetters(src.slice(i, j));
      i = j;
      continue;
    }
    if (c === 'π') { push('const', 'pi'); i++; continue; }
    if (GREEK_CHARS[c]) { push('id', GREEK_CHARS[c]); i++; continue; }
    if (c === '·' || c === '×') { push('sym', '*'); i++; continue; }
    if (c === '÷') { push('sym', '/'); i++; continue; }
    if (c === '−') { push('sym', '-'); i++; continue; }
    if (c === '[') { push('sym', '['); i++; continue; }
    if (c === ']') { push('sym', ']'); i++; continue; }
    if (c === '<' || c === '>') { push('cmp', c); i++; continue; }
    if (c === '&') { push('amp', '&'); i++; continue; }
    if ('+-*/^_(){}|,=!'.includes(c)) { push('sym', c); i++; continue; }
    throw new TexError(`无法识别的字符 “${c}”`);
  }
  return out;
}

const num = (v) => ({ k: 'num', v });
const bin = (op, a, b) => ({ k: 'bin', op, a, b });
const neg = (a) => ({ k: 'neg', a });
const call = (fn, ...args) => ({ k: 'call', fn, args });
const fact = (a) => ({ k: 'fact', a });

const INVERSE = { sin: 'asin', cos: 'acos', tan: 'atan', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' };

class Parser {
  constructor(tokens) {
    this.t = tokens;
    this.i = 0;
    this.bars = 0; // 当前层里未闭合的裸 | 个数
  }

  peek() { return this.t[this.i]; }
  next() { return this.t[this.i++]; }
  isSym(v) { const k = this.peek(); return !!k && k.type === 'sym' && k.value === v; }
  eat(v) { if (this.isSym(v)) { this.i++; return true; } return false; }
  isType(type) { const k = this.peek(); return !!k && k.type === type; }
  eatType(type) { if (this.isType(type)) { this.i++; return true; } return false; }
  expect(v) { if (!this.eat(v)) throw new TexError(`缺少 “${v}”`); }

  startsPrimary(k) {
    if (!k) return false;
    if (['num', 'id', 'const', 'fn', 'frac', 'sqrt', 'absL', 'sum', 'int', 'casesStart'].includes(k.type)) return true;
    if (k.type === 'sym') {
      if (k.value === '(' || k.value === '{' || k.value === '[') return true;
      if (k.value === '|') return this.bars === 0;
    }
    return false;
  }

  // 进入括号一类的新层时，裸 | 的计数重新开始
  scoped(fn) {
    const saved = this.bars;
    this.bars = 0;
    const r = fn();
    this.bars = saved;
    return r;
  }

  parseExpr() {
    let left = this.parseTerm();
    for (;;) {
      if (this.eat('+')) left = bin('+', left, this.parseTerm());
      else if (this.eat('-')) left = bin('-', left, this.parseTerm());
      else return left;
    }
  }

  parseTerm() {
    let left = this.parseUnary();
    for (;;) {
      if (this.eat('*')) left = bin('*', left, this.parseUnary());
      else if (this.eat('/')) left = bin('/', left, this.parseUnary());
      else if (this.startsPrimary(this.peek())) left = bin('*', left, this.parsePower());
      else return left;
    }
  }

  parseUnary() {
    if (this.eat('-')) return neg(this.parseUnary());
    if (this.eat('+')) return this.parseUnary();
    return this.parsePower();
  }

  parsePower() {
    let base = this.parsePrimary();
    while (this.eat('!')) base = fact(base);
    if (this.eat('^')) return bin('^', base, this.parseScriptArg());
    if (this.isSym('_')) throw new TexError('不支持下标');
    return base;
  }

  // 读取 {…} 内部的 token，支持嵌套括号
  groupTokens() {
    this.expect('{');
    const start = this.i;
    let depth = 1;
    while (this.i < this.t.length) {
      const k = this.t[this.i++];
      if (k.type === 'sym' && k.value === '{') depth++;
      else if (k.type === 'sym' && k.value === '}') {
        depth--;
        if (!depth) return this.t.slice(start, this.i - 1);
      }
    }
    throw new TexError('括号不匹配');
  }

  boundTokens() {
    if (this.isSym('{')) return this.groupTokens();
    const k = this.next();
    if (!k) throw new TexError('公式不完整');
    if (k.type === 'sym' && k.value === '-') {
      const n = this.next();
      if (!n || n.type !== 'num') throw new TexError('公式不完整');
      return [k, n];
    }
    if (!['num', 'id', 'const'].includes(k.type)) throw new TexError('上下界要写成数字或用 {…} 括起来');
    return [k];
  }

  parseCondition() {
    let left = this.parseExpr();
    let out = null;
    for (;;) {
      const k = this.peek();
      const op = k && k.type === 'cmp' ? k.value : this.isSym('=') ? '===' : null;
      if (!op) break;
      this.next();
      const right = this.parseExpr();
      const cmp = { k: 'cmp', op, a: left, b: right };
      out = out ? { k: 'and', a: out, b: cmp } : cmp;
      left = right;
    }
    if (!out) throw new TexError('cases 的条件里要有比较运算');
    return out;
  }

  parseBounded(kind) {
    let from = null;
    let to = null;
    let index = null;
    if (this.eat('_')) {
      const toks = this.boundTokens();
      const eq = toks.findIndex((k) => k.type === 'sym' && k.value === '=');
      if (kind === 'sum') {
        if (eq !== 1 || toks[0].type !== 'id') throw new TexError('求和下标要写成 i=1 的形式');
        index = toks[0].value;
        from = parseTokens(toks.slice(eq + 1));
      } else {
        if (eq >= 0) throw new TexError('积分下限只能填数值或式子');
        from = parseTokens(toks);
      }
    }
    if (this.eat('^')) to = parseTokens(this.boundTokens());
    if (!from || !to) throw new TexError(`${kind === 'sum' ? '求和' : '定积分'}要写出上下界`);
    return { from, to, index };
  }

  // ^、_、\frac 后面的参数：{…} 或者单个记号（TeX 规则：x^12 是 x^1·2）
  parseScriptArg() {
    const k = this.peek();
    if (!k) throw new TexError('公式不完整');
    if (k.type === 'sym' && k.value === '{') return this.parsePrimary();
    if (k.type === 'sym' && k.value === '-') { this.i++; return neg(this.parseScriptArg()); }
      if (k.type === 'num') {
        // 只对纯数字串应用 TeX 的「取首位」规则；"1e3" 这类科学计数法要整体解析
        if (k.value.length > 1 && /^[0-9]/.test(k.value) && /^[0-9.]+$/.test(k.value)) {
        const d = k.value[0];
        this.t[this.i] = { type: 'num', value: k.value.slice(1) };
        return num(Number(d));
      }
      return this.parsePrimary();
    }
    return this.parsePrimary();
  }

  parsePrimary() {
    const k = this.next();
    if (!k) throw new TexError('公式不完整');
    switch (k.type) {
      case 'num': {
        const v = Number(k.value);
        if (!Number.isFinite(v)) throw new TexError(`数字 “${k.value}” 写法有误`);
        return num(v);
      }
      case 'id': return { k: 'var', name: k.value };
      case 'const': return { k: 'const', name: k.value };
      case 'frac': {
        const a = this.parseScriptArg();
        const b = this.parseScriptArg();
        return bin('/', a, b);
      }
      case 'sqrt': {
        let n = null;
        if (this.eat('[')) {
          n = this.scoped(() => this.parseExpr());
          this.expect(']');
        }
        const a = this.parseScriptArg();
        return n ? call('root', a, n) : call('sqrt', a);
      }
      case 'absL': {
        const e = this.scoped(() => this.parseExpr());
        const c = this.next();
        if (!c || c.type !== 'absR') throw new TexError('绝对值符号不匹配');
        return call('abs', e);
      }
      case 'sum': {
        const { from, to, index } = this.parseBounded('sum');
        return { k: 'sum', index, from, to, body: this.parsePower() };
      }
      case 'int': {
        const { from, to } = this.parseBounded('int');
        // 被积表达式遇到同层的 d + 变量才结束，否则 2t\,dt 会被截成 2
        let depth = 0;
        let stop = -1;
        for (let j = this.i; j < this.t.length - 1; j++) {
          const k = this.t[j];
          if (k.type === 'sym' && ['(', '{', '['].includes(k.value)) depth++;
          else if (k.type === 'sym' && [')', '}', ']'].includes(k.value)) depth--;
          else if (depth === 0 && k.type === 'id' && k.value === 'd' && this.t[j + 1].type === 'id') { stop = j; break; }
        }
        if (stop < 0) throw new TexError('定积分要写出积分变量，如 dx');
        const varName = this.t[stop + 1].value;
        const saved = this.t;
        this.t = saved.slice(0, stop);
        const body = this.parseExpr();
        if (this.i !== this.t.length) throw new TexError('被积表达式写法有误');
        this.t = saved;
        this.i = stop + 2;
        return { k: 'int', var: varName, from, to, body };
      }
      case 'casesStart': {
        const branches = [];
        for (;;) {
          const value = this.parsePower();
          if (!this.eatType('amp')) throw new TexError('cases 每行要写成 式子 & 条件');
          const test = this.parseCondition();
          branches.push({ test, value });
          if (this.eatType('row')) continue;
          break;
        }
        if (!this.isType('casesEnd')) throw new TexError('cases 缺少 \\end{cases}');
        const end = this.next();
        if (!end || end.type !== 'casesEnd') throw new TexError('cases 缺少 \\end{cases}');
        return { k: 'cases', branches };
      }
      case 'fn': return this.parseFn(k.value);
      case 'sym': {
        if (k.value === '(' || k.value === '[') {
          const e = this.scoped(() => this.parseExpr());
          if (!this.eat(')') && !this.eat(']')) throw new TexError('括号不匹配');
          return e;
        }
        if (k.value === '{') {
          const e = this.scoped(() => this.parseExpr());
          this.expect('}');
          return e;
        }
        if (k.value === '|') {
          this.bars++;
          const e = this.parseExpr();
          this.bars--;
          if (!this.eat('|')) throw new TexError('绝对值符号不匹配');
          return call('abs', e);
        }
        throw new TexError(`这里不应该出现 “${k.value}”`);
      }
      default:
        throw new TexError('公式写法有误');
    }
  }

  parseFn(name) {
    let base = null;
    let power = null;
    if (this.eat('_')) base = this.parseScriptArg();
    if (this.eat('^')) power = this.parseScriptArg();

    const k = this.peek();
    let arg;
    if (k && (k.type === 'absL' || (k.type === 'sym' && (k.value === '(' || k.value === '{' || k.value === '[')))) {
      arg = this.parsePrimary();
    } else {
      // \sin 2x、\sin x^2 这类不带括号的写法：自变量取到下一个函数或括号之前
      const negative = this.eat('-');
      if (!this.startsPrimary(this.peek())) throw new TexError(`函数 ${name} 缺少自变量`);
      arg = this.parsePower();
      for (;;) {
        const p = this.peek();
        if (!this.startsPrimary(p) || p.type === 'fn') break;
        if (p.type === 'sym' && (p.value === '(' || p.value === '[')) break;
        arg = bin('*', arg, this.parsePower());
      }
      if (negative) arg = neg(arg);
    }

    let fn = name;
    const isMinusOne = power && power.k === 'neg' && power.a.k === 'num' && power.a.v === 1;
    if (isMinusOne && INVERSE[name]) { fn = INVERSE[name]; power = null; }

    let node;
    if (base) {
      if (fn !== 'log') throw new TexError(`${name} 不能带下标`);
      node = call('logb', arg, base);
    } else node = call(fn, arg);
    return power ? bin('^', node, power) : node;
  }
}

function parseTokens(tokens) {
  if (!tokens.length) throw new TexError('请输入公式');
  const p = new Parser(tokens);
  const ast = p.parseExpr();
  if (p.i < tokens.length) {
    const k = tokens[p.i];
    throw new TexError(`这里不应该出现 “${k.value}”`);
  }
  return ast;
}

const isEq = (k) => k.type === 'sym' && k.value === '=';

export function parseTex(src) {
  let tokens = tokenize(src);
  // 允许写成 “y = …”，只剥离最外层、左边是简单变量名的赋值；
  // 求和下标、cases 条件里的等号要留给各自的解析器。
  let depth = 0;
  let eq = -1;
  for (let i = 0; i < tokens.length; i++) {
    const k = tokens[i];
    if (k.type === 'sym' && ['{', '(', '['].includes(k.value)) depth++;
    else if (k.type === 'sym' && ['}', ')', ']'].includes(k.value)) depth--;
    else if (isEq(k) && depth === 0) { eq = i; break; }
  }
  if (eq > 0 && tokens.slice(0, eq).every((k) => k.type === 'id' || (k.type === 'sym' && ['(', ')'].includes(k.value)))) {
    tokens = tokens.slice(eq + 1);
  }
  return parseTokens(tokens);
}

// 隐式方程 “左边 = 右边”，返回 左边 − 右边；没有等号时当作 “… = 0”
export function parseEquation(src) {
  const tokens = tokenize(src);
  const eqs = tokens.map((k, idx) => (isEq(k) ? idx : -1)).filter((idx) => idx >= 0);
  if (eqs.length > 1) throw new TexError('方程里只能有一个等号');
  if (!eqs.length) return parseTokens(tokens);
  const left = tokens.slice(0, eqs[0]);
  const right = tokens.slice(eqs[0] + 1);
  if (!left.length || !right.length) throw new TexError('等号两边都要有式子');
  return { k: 'bin', op: '-', a: parseTokens(left), b: parseTokens(right) };
}

// 不等式 “左边 < 右边” 等，返回 { k: 'cmp', op, a, b }；op 用 JS 比较运算。
// 只认最外层的一个比较符；连写（a<b<c）会按线性区间识别（见 classifyEquation）。
export function parseInequality(src) {
  const tokens = tokenize(src);
  let depth = 0;
  let cmp = -1;
  for (let i = 0; i < tokens.length; i++) {
    const k = tokens[i];
    if (k.type === 'sym' && ['{', '(', '['].includes(k.value)) depth++;
    else if (k.type === 'sym' && ['}', ')', ']'].includes(k.value)) depth--;
    else if (depth === 0 && k.type === 'cmp') { cmp = i; break; }
  }
  if (cmp < 0) return null;
  const op = tokens[cmp].value;
  const left = tokens.slice(0, cmp);
  const right = tokens.slice(cmp + 1);
  if (!left.length || !right.length) throw new TexError('不等号两边都要有式子');
  return { k: 'cmp', op, a: parseTokens(left), b: parseTokens(right) };
}

// 按等号拆成几段，各自解析成语法树；“A = B = C” 这样的连等式给出三段
export function parseChain(src) {
  const parts = [[]];
  for (const k of tokenize(src)) {
    if (isEq(k)) parts.push([]);
    else parts[parts.length - 1].push(k);
  }
  if (parts.length > 1 && parts.some((p) => !p.length)) throw new TexError('等号两边都要有式子');
  return parts.map(parseTokens);
}

// 语法树里出现过的变量名
export function usedVars(ast, out = new Set()) {
  if (!ast || typeof ast !== 'object') return out;
  if (Array.isArray(ast)) { ast.forEach((n) => usedVars(n, out)); return out; }
  // 求和索引、积分变量是局部量，不应变成滑块参数
  if (ast.k === 'sum' || ast.k === 'int') {
    usedVars(ast.from, out);
    usedVars(ast.to, out);
    const inner = usedVars(ast.body, new Set());
    inner.delete(ast.k === 'sum' ? ast.index : ast.var);
    inner.forEach((v) => out.add(v));
    return out;
  }
  if (ast.k === 'var') out.add(ast.name);
  for (const val of Object.values(ast)) usedVars(val, out);
  return out;
}

// 运行时辅助函数
const H = {
  // 有理数次幂 a^(p/q)，q 为奇数时允许负底数（这样 x^{1/3}、x^{2/3} 在负半轴也有图像）
  rpow(a, p, q) {
    if (a >= 0) return Math.pow(a, p / q);
    const m = Math.pow(-a, p / q);
    return p % 2 === 0 ? m : -m;
  },
  root(a, n) {
    if (a < 0 && Number.isInteger(n) && Math.abs(n % 2) === 1) return -Math.pow(-a, 1 / n);
    return Math.pow(a, 1 / n);
  },
  fact(n) {
    if (!Number.isInteger(n) || n < 0) return NaN;
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  },
  sum(fn, from, to) {
    const lo = Math.ceil(from);
    const hi = Math.floor(to);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi || hi - lo > 1e6) return NaN;
    let s = 0;
    for (let i = lo; i <= hi; i++) s += fn(i);
    return s;
  },
  integral(fn, a, b) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
    if (a > b) return -H.integral(fn, b, a);
    if (a === b) return 0;
    const simpson = (l, r, fl, fm, fr) => (r - l) / 6 * (fl + 4 * fm + fr);
    const tol = 1e-10;
    const rec = (l, r, fl, fm, fr, whole, depth) => {
      const m = (l + r) / 2;
      const flm = fn((l + m) / 2);
      const frm = fn((m + r) / 2);
      const left = simpson(l, m, fl, flm, fm);
      const right = simpson(m, r, fm, frm, fr);
      const delta = left + right - whole;
      if (depth <= 0 || Math.abs(delta) <= 15 * tol) return left + right + delta / 15;
      return rec(l, m, fl, flm, fm, left, depth - 1) + rec(m, r, fm, frm, fr, right, depth - 1);
    };
    const m = (a + b) / 2;
    const fa = fn(a);
    const fm = fn(m);
    const fb = fn(b);
    return rec(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), 16);
  },
  sech: (x) => 1 / Math.cosh(x),
  csch: (x) => 1 / Math.sinh(x),
  coth: (x) => 1 / Math.tanh(x),
};

const UNARY = {
  sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan',
  arcsin: 'Math.asin', arccos: 'Math.acos', arctan: 'Math.atan',
  asin: 'Math.asin', acos: 'Math.acos', atan: 'Math.atan',
  asinh: 'Math.asinh', acosh: 'Math.acosh', atanh: 'Math.atanh',
  sinh: 'Math.sinh', cosh: 'Math.cosh', tanh: 'Math.tanh',
  ln: 'Math.log', log: 'Math.log10', lg: 'Math.log10', exp: 'Math.exp',
  sqrt: 'Math.sqrt', abs: 'Math.abs', sgn: 'Math.sign', sign: 'Math.sign',
  floor: 'Math.floor', ceil: 'Math.ceil',
  sech: 'H.sech', csch: 'H.csch', coth: 'H.coth',
};

const intLiteral = (n) => {
  if (n.k === 'num' && Number.isInteger(n.v)) return n.v;
  if (n.k === 'neg') { const v = intLiteral(n.a); return v === null ? null : -v; }
  return null;
};

function gen(n, ctx) {
  switch (n.k) {
    case 'num': return `(${n.v})`;
    case 'const': return n.name === 'pi' ? 'Math.PI' : 'Math.E';
    case 'var':
      if (ctx.vars.includes(n.name)) return `v_${n.name}`;
      ctx.params.add(n.name);
      return `P.${n.name}`;
    case 'neg': return `(-${gen(n.a, ctx)})`;
    case 'bin': {
      if (n.op === '^') {
        if (n.b.k === 'bin' && n.b.op === '/') {
          const p = intLiteral(n.b.a);
          const q = intLiteral(n.b.b);
          if (p !== null && q !== null && Math.abs(q % 2) === 1) return `H.rpow(${gen(n.a, ctx)},${p},${q})`;
        }
        return `Math.pow(${gen(n.a, ctx)},${gen(n.b, ctx)})`;
      }
      return `(${gen(n.a, ctx)}${n.op}${gen(n.b, ctx)})`;
    }
    case 'fact': return `H.fact(${gen(n.a, ctx)})`;
    case 'sum': {
      const inner = { ...ctx, vars: [...ctx.vars, n.index] };
      return `H.sum(function(v_${n.index}){return ${gen(n.body, inner)};},${gen(n.from, ctx)},${gen(n.to, ctx)})`;
    }
    case 'int': {
      const inner = { ...ctx, vars: [...ctx.vars, n.var] };
      return `H.integral(function(v_${n.var}){return ${gen(n.body, inner)};},${gen(n.from, ctx)},${gen(n.to, ctx)})`;
    }
    case 'cases': {
      if (!n.branches.length) throw new TexError('cases 里要有分支');
      let expr = 'NaN';
      for (let i = n.branches.length - 1; i >= 0; i--) {
        const b = n.branches[i];
        expr = `((${gen(b.test, ctx)})?(${gen(b.value, ctx)}):${expr})`;
      }
      return expr;
    }
    case 'cmp': return `((${gen(n.a, ctx)})${n.op}(${gen(n.b, ctx)}))`;
    case 'and': return `((${gen(n.a, ctx)})&&(${gen(n.b, ctx)}))`;
    case 'call': {
      const a = n.args.map((x) => gen(x, ctx));
      if (n.fn === 'root') return `H.root(${a[0]},${a[1]})`;
      if (n.fn === 'logb') return `(Math.log(${a[0]})/Math.log(${a[1]}))`;
      if (n.fn === 'cot') return `(1/Math.tan(${a[0]}))`;
      if (n.fn === 'sec') return `(1/Math.cos(${a[0]}))`;
      if (n.fn === 'csc') return `(1/Math.sin(${a[0]}))`;
      const f = UNARY[n.fn];
      if (!f) throw new TexError(`不支持的函数 ${n.fn}`);
      return `${f}(${a[0]})`;
    }
    default: throw new TexError('公式写法有误');
  }
}

// 把语法树编译成 fn(...vars, P)。不在 vars 里的字母视为参数，从 P 里取值。
export function compile(ast, vars) {
  const ctx = { vars, params: new Set() };
  const body = gen(ast, ctx);
  const raw = new Function('H', ...vars.map((v) => `v_${v}`), 'P', `return ${body};`);
  return { fn: raw.bind(null, H), params: [...ctx.params] };
}

export function compileTex(src, vars) {
  return compile(parseTex(src), vars);
}

export function compileEquation(src, vars) {
  return compile(parseEquation(src), vars);
}

// 区间端点这类不含变量的输入，例如 “2pi”、“-\pi/2”
export function evalConstant(src) {
  const { fn, params } = compileTex(String(src), []);
  if (params.length) throw new TexError(`这里只能填数值，不能含 ${params.join('、')}`);
  const v = fn({});
  if (!Number.isFinite(v)) throw new TexError('不是有效的数值');
  return v;
}
