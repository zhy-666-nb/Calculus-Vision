import type { ExactValueInfo } from '../types/calculus';
import { normalizeExpression, parsePiecewiseBranches } from './expression';

/** 最大公约数 */
function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

/** 连分数有理数逼近 */
function approximateRational(val: number, maxDen = 120, tol = 1e-9): [number, number] | null {
  if (!Number.isFinite(val)) return null;
  const sign = val < 0 ? -1 : 1;
  const absVal = Math.abs(val);
  if (absVal < tol) return [0, 1];
  if (Math.abs(absVal - Math.round(absVal)) < tol) {
    return [sign * Math.round(absVal), 1];
  }

  let h1 = 1;
  let h0 = 0;
  let k1 = 0;
  let k0 = 1;
  let x = absVal;
  for (let i = 0; i < 20; i++) {
    const a = Math.floor(x);
    const h2 = a * h1 + h0;
    const k2 = a * k1 + k0;
    if (k2 > maxDen) break;
    if (Math.abs(absVal - h2 / k2) < tol) {
      const g = gcd(h2, k2);
      return [sign * (h2 / g), k2 / g];
    }
    h0 = h1;
    h1 = h2;
    k0 = k1;
    k1 = k2;
    const frac = x - a;
    if (frac < 1e-12) break;
    x = 1 / frac;
  }
  return null;
}

/**
 * 格式化数字（保留合适小数位并消除 -0）
 */
export function formatNumber(val: number, digits = 6): string {
  if (!Number.isFinite(val)) return '未定义';
  if (Math.abs(val) < 1e-12) return '0';
  const rounded = Number(val.toFixed(digits));
  if (Math.abs(rounded) < 1e-12) return '0';
  return String(rounded);
}

/**
 * 将高精度数值识别为精确符号值（整数、有理数、p*pi/q、p*sqrt(k)/q）
 */
export function formatExactValue(val: number, tol = 1e-8): ExactValueInfo {
  if (!Number.isFinite(val)) {
    return { exactLatex: null, exactText: null, decimal: '未定义', isExact: false };
  }
  const decimal = formatNumber(val, 6);
  if (Math.abs(val) < tol) {
    return { exactLatex: '0', exactText: '0', decimal: '0', isExact: true };
  }

  // 1. 优先匹配整数
  if (Math.abs(val - Math.round(val)) < Math.max(tol, 1e-8)) {
    const iv = Math.round(val);
    return { exactLatex: `${iv}`, exactText: `${iv}`, decimal, isExact: true };
  }

  // 2. 优先匹配 p * pi / q 形式（含 pi/3, 2pi/3, pi/2, 2pi，避免被大分母分数误吞）
  const piRat = approximateRational(val / Math.PI, 36, Math.min(tol, 1e-4));
  if (piRat) {
    const [p, q] = piRat;
    const signStr = p < 0 ? '-' : '';
    const ap = Math.abs(p);
    const numLatex = ap === 1 ? '\\pi' : `${ap}\\pi`;
    const numText = ap === 1 ? 'π' : `${ap}π`;
    if (q === 1) {
      return {
        exactLatex: `${signStr}${numLatex}`,
        exactText: `${signStr}${numText}`,
        decimal,
        isExact: true,
      };
    }
    return {
      exactLatex: `${signStr}\\frac{${numLatex}}{${q}}`,
      exactText: `${signStr}${numText}/${q}`,
      decimal,
      isExact: true,
    };
  }

  // 3. 有理数分数（使用更严格的容差与合理分母上限，避免 111/106 伪匹配 π/3）
  const ratTol = Math.min(tol, 1e-6);
  const rat = approximateRational(val, 60, ratTol);
  if (rat) {
    const [p, q] = rat;
    if (q === 1) {
      return { exactLatex: `${p}`, exactText: `${p}`, decimal, isExact: true };
    }
    const signStr = p < 0 ? '-' : '';
    return {
      exactLatex: `${signStr}\\frac{${Math.abs(p)}}{${q}}`,
      exactText: `${p}/${q}`,
      decimal,
      isExact: true,
    };
  }

  // 3. p * pi^2 / q 形式
  const pi2Rat = approximateRational(val / (Math.PI * Math.PI), 32, tol);
  if (pi2Rat) {
    const [p, q] = pi2Rat;
    const signStr = p < 0 ? '-' : '';
    const ap = Math.abs(p);
    const numLatex = ap === 1 ? '\\pi^2' : `${ap}\\pi^2`;
    const numText = ap === 1 ? 'π²' : `${ap}π²`;
    if (q === 1) {
      return {
        exactLatex: `${signStr}${numLatex}`,
        exactText: `${signStr}${numText}`,
        decimal,
        isExact: true,
      };
    }
    return {
      exactLatex: `${signStr}\\frac{${numLatex}}{${q}}`,
      exactText: `${signStr}${numText}/${q}`,
      decimal,
      isExact: true,
    };
  }

  // 4. 常见平方根倍数 p * sqrt(k) / q
  const rads = [2, 3, 5, 6, 7];
  for (const k of rads) {
    const r = approximateRational(val / Math.sqrt(k), 24, tol);
    if (r) {
      const [p, q] = r;
      const signStr = p < 0 ? '-' : '';
      const ap = Math.abs(p);
      const numLatex = ap === 1 ? `\\sqrt{${k}}` : `${ap}\\sqrt{${k}}`;
      const numText = ap === 1 ? `√${k}` : `${ap}√${k}`;
      if (q === 1) {
        return {
          exactLatex: `${signStr}${numLatex}`,
          exactText: `${signStr}${numText}`,
          decimal,
          isExact: true,
        };
      }
      return {
        exactLatex: `${signStr}\\frac{${numLatex}}{${q}}`,
        exactText: `${signStr}${numText}/${q}`,
        decimal,
        isExact: true,
      };
    }
  }

  return { exactLatex: null, exactText: null, decimal, isExact: false };
}

/**
 * 格式化简洁的人类可读表达式（例如 2*x -> 2x，1*x^2 -> x^2）
 */
export function prettifyExpression(expr: string): string {
  let s = expr.replace(/\s+/g, '');
  s = s.replace(/\+-\s*/g, '-');
  s = s.replace(/-\+\s*/g, '-');
  s = s.replace(/--\s*/g, '+');
  s = s.replace(/(\d)\*([a-zA-Z(])/g, '$1$2');
  s = s.replace(/\*\(/g, '(');
  s = s.replace(/\)\*/g, ')');
  s = s.replace(/\^1(?![0-9.])/g, '');
  s = s.replace(/(?<![0-9.])1\*([a-zA-Z(])/g, '$1');
  s = s.replace(/\+/g, ' + ').replace(/(?<=[^\s+\-*/^(eE])-/g, ' - ');
  return s.trim();
}

/**
 * 条件表达式转 LaTeX
 */
function conditionToLatex(cond: string): string {
  return cond
    .trim()
    .replace(/<=/g, '\\le ')
    .replace(/>=/g, '\\ge ')
    .replace(/!=/g, '\\ne ')
    .replace(/\bpi\b/gi, '\\pi ')
    .replace(/\belse\b|\botherwise\b/gi, '\\text{其他}');
}

/**
 * 递归式表达式转规范 LaTeX（不依赖 mathjs 自动乱排项序）
 */
function exprFragmentToLatex(input: string): string {
  let s = input.trim();
  if (!s) return '';

  // 先去掉多余的最外层括号
  s = s.replace(/\*\*/g, '^');

  // 将 abs(...) 转为 \left|...\right|
  const convertFnAbs = (str: string): string => {
    let out = '';
    let i = 0;
    while (i < str.length) {
      if (str.slice(i, i + 4) === 'abs(') {
        let depth = 1;
        let j = i + 4;
        while (j < str.length && depth > 0) {
          if (str[j] === '(') depth++;
          else if (str[j] === ')') depth--;
          j++;
        }
        const inner = str.slice(i + 4, j - 1);
        out += `\\left|${convertFnAbs(inner)}\\right|`;
        i = j;
      } else if (str.slice(i, i + 5) === 'sqrt(') {
        let depth = 1;
        let j = i + 5;
        while (j < str.length && depth > 0) {
          if (str[j] === '(') depth++;
          else if (str[j] === ')') depth--;
          j++;
        }
        const inner = str.slice(i + 5, j - 1);
        out += `\\sqrt{${convertFnAbs(inner)}}`;
        i = j;
      } else if (str.slice(i, i + 4) === 'exp(') {
        let depth = 1;
        let j = i + 4;
        while (j < str.length && depth > 0) {
          if (str[j] === '(') depth++;
          else if (str[j] === ')') depth--;
          j++;
        }
        const inner = str.slice(i + 4, j - 1);
        out += `e^{${convertFnAbs(inner)}}`;
        i = j;
      } else {
        out += str[i];
        i++;
      }
    }
    return out;
  };

  s = convertFnAbs(s);

  // 将简单的 a/b 转换为 \frac{a}{b}（处理括号分子/分母）
  s = convertSimpleFractions(s);

  // 替换常见函数与常量
  s = s
    .replace(/\blog10\(/gi, '\\log_{10}(')
    .replace(/\blog2\(/gi, '\\log_{2}(')
    .replace(/\bln\(/gi, '\\ln(')
    .replace(/\blog\(/gi, '\\log_{10}(')
    .replace(/\bsin\(/gi, '\\sin(')
    .replace(/\bcos\(/gi, '\\cos(')
    .replace(/\btan\(/gi, '\\tan(')
    .replace(/\bcot\(/gi, '\\cot(')
    .replace(/\bsec\(/gi, '\\sec(')
    .replace(/\bcsc\(/gi, '\\csc(')
    .replace(/\basin\(/gi, '\\arcsin(')
    .replace(/\bacos\(/gi, '\\arccos(')
    .replace(/\batan\(/gi, '\\arctan(')
    .replace(/\bsinh\(/gi, '\\sinh(')
    .replace(/\bcosh\(/gi, '\\cosh(')
    .replace(/\btanh\(/gi, '\\tanh(')
    .replace(/\bpi\b/gi, '\\pi')
    .replace(/\^(\(-?\d+(?:\.\d+)?\)|-?\d+(?:\.\d+)?|[a-zA-Z])/g, (_, exp) => {
      const cleaned = exp.startsWith('(') && exp.endsWith(')') ? exp.slice(1, -1) : exp;
      return `^{${cleaned}}`;
    })
    .replace(/\*\s*/g, ' \\cdot ');

  // 消除数字与变量之间多余的 \cdot
  s = s.replace(/(\d)\s*\\cdot\s*(x|t|\\pi|\\sin|\\cos|\\tan|\\ln|\\log|e\^|\\left|\\sqrt)/g, '$1$2');
  s = s.replace(/\+-\s*/g, '- ');
  s = s.replace(/\+\s*-/g, '- ');
  return s.trim();
}

function findLeftOperand(s: string, slashIdx: number): { start: number; text: string } {
  let i = slashIdx - 1;
  while (i >= 0 && s[i] === ' ') i--;
  if (i < 0) return { start: slashIdx, text: '' };
  if (s[i] === ')') {
    let depth = 1;
    i--;
    while (i >= 0 && depth > 0) {
      if (s[i] === ')') depth++;
      else if (s[i] === '(') depth--;
      i--;
    }
    // 跳过紧邻的函数名
    let fnStart = i;
    while (fnStart >= 0 && /[a-zA-Z\\_]/.test(s[fnStart])) fnStart--;
    return { start: fnStart + 1, text: s.slice(fnStart + 1, slashIdx).trim() };
  }
  while (i >= 0 && /[a-zA-Z0-9._^\\{}]/.test(s[i])) i--;
  return { start: i + 1, text: s.slice(i + 1, slashIdx).trim() };
}

function findRightOperand(s: string, slashIdx: number): { end: number; text: string } {
  let i = slashIdx + 1;
  while (i < s.length && s[i] === ' ') i++;
  if (i >= s.length) return { end: slashIdx + 1, text: '' };
  if (s[i] === '(') {
    let depth = 1;
    const start = i;
    i++;
    while (i < s.length && depth > 0) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      i++;
    }
    return { end: i, text: s.slice(start + 1, i - 1).trim() };
  }
  const start = i;
  if (s[i] === '\\') {
    i++;
    while (i < s.length && /[a-zA-Z]/.test(s[i])) i++;
  }
  while (i < s.length && /[a-zA-Z0-9._^]/.test(s[i])) {
    if (s[i] === '^' && s[i + 1] === '{') {
      i += 2;
      let d = 1;
      while (i < s.length && d > 0) {
        if (s[i] === '{') d++;
        else if (s[i] === '}') d--;
        i++;
      }
    } else {
      i++;
    }
  }
  return { end: i, text: s.slice(start, i).trim() };
}

function stripOuterParens(text: string): string {
  let t = text.trim();
  while (t.startsWith('(') && t.endsWith(')')) {
    let depth = 0;
    let ok = true;
    for (let i = 0; i < t.length - 1; i++) {
      if (t[i] === '(') depth++;
      else if (t[i] === ')') depth--;
      if (depth === 0) {
        ok = false;
        break;
      }
    }
    if (!ok) break;
    t = t.slice(1, -1).trim();
  }
  return t;
}

function convertSimpleFractions(input: string): string {
  let s = input;
  let guard = 0;
  while (s.includes('/') && guard < 12) {
    guard++;
    const idx = s.indexOf('/');
    const left = findLeftOperand(s, idx);
    const right = findRightOperand(s, idx);
    if (!left.text || !right.text) break;
    const num = stripOuterParens(left.text);
    const den = stripOuterParens(right.text);
    s = `${s.slice(0, left.start)}\\frac{${num}}{${den}}${s.slice(right.end)}`;
  }
  return s;
}

/**
 * 将数学表达式转为美观的 LaTeX 字符串（支持分段函数）
 */
export function toLatex(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  const pairs = parsePiecewiseBranches(trimmed);
  if (pairs) {
    const rows = pairs
      .map((p) => `${exprFragmentToLatex(normalizeExpression(p.expr))}, & ${conditionToLatex(p.condition)}`)
      .join(' \\\\ ');
    return `\\begin{cases} ${rows} \\end{cases}`;
  }

  const normalized = normalizeExpression(trimmed);
  return exprFragmentToLatex(normalized);
}
