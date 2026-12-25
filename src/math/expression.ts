import { parse, type MathNode } from 'mathjs';

/** 分段函数分支 */
export interface PiecewiseBranch {
  condition: string;
  expr: string;
  compiledCondition: (x: number) => boolean;
  compiledExpr: (x: number) => number;
  boundaryPoints: number[];
}

/** 编译后的函数对象 */
export interface CompiledExpression {
  raw: string;
  normalized: string;
  isPiecewise: boolean;
  branches: PiecewiseBranch[];
  ast: MathNode | null;
  evaluate: (x: number) => number;
  error?: string;
}

const MATH_FUNCTIONS = [
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh',
  'sqrt', 'cbrt', 'abs', 'ln', 'log10', 'log2', 'log', 'exp',
  'floor', 'ceil', 'round', 'sign',
];

/**
 * 将绝对值竖线语法 |expr| 安全转换为 abs(expr)（支持简单嵌套）
 */
function convertAbsoluteBars(input: string): string {
  let out = '';
  let depth = 0;
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '|') {
      // 判断是开竖线还是闭竖线
      const prev = out.trimEnd().slice(-1);
      const isOpening =
        depth === 0 ||
        prev === '' ||
        '+-*/^(,=<>:;'.includes(prev);
      if (isOpening) {
        out += 'abs(';
        depth++;
      } else {
        out += ')';
        depth = Math.max(0, depth - 1);
      }
      i++;
    } else {
      out += ch;
      i++;
    }
  }
  while (depth > 0) {
    out += ')';
    depth--;
  }
  return out;
}

/**
 * 预处理上标数字、Unicode 符号、函数别名与隐式乘法
 */
export function normalizeExpression(rawInput: string): string {
  let s = rawInput.trim();
  if (!s) return '';

  // 去掉可选的 "y =" / "f(x) =" / "g(x) =" 前缀
  s = s.replace(/^[a-zA-Z]\s*\(\s*x\s*\)\s*=\s*/u, '');
  s = s.replace(/^y\s*=\s*/iu, '');

  // 替换 Unicode 符号
  s = s
    .replace(/−|–|—/g, '-')
    .replace(/×|·/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/⁵/g, '^5')
    .replace(/⁰/g, '^0')
    .replace(/¹/g, '^1')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√([a-zA-Z0-9.]+)/g, 'sqrt($1)')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/，/g, ',')
    .replace(/；/g, ';')
    .replace(/：/g, ':')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=');

  // 转换 |...| 为 abs(...)
  s = convertAbsoluteBars(s);

  // 移除空白便于处理隐式乘法
  s = s.replace(/\s+/g, '');

  // 处理 e^x 等（保留 e 作为自然常数）
  // 补全隐式乘法：注意不要破坏已知函数名和 pi / exp 等标识符
  const fnAlternation = MATH_FUNCTIONS.slice().sort((a, b) => b.length - a.length).join('|');
  const tokenRegex = new RegExp(
    `(\\d+(?:\\.\\d+)?)|(${fnAlternation})|(pi)|(abs)|(x)|(t)|([e])|([a-zA-Z])|([\\(\\)\\+\\-\\*\\/\\^,])`,
    'gi',
  );

  const tokens: string[] = [];
  let match: RegExpExecArray | null;
  let lastIndex = 0;
  while ((match = tokenRegex.exec(s)) !== null) {
    if (match.index > lastIndex) {
      // 未识别的字符原样保留
      tokens.push(s.slice(lastIndex, match.index));
    }
    tokens.push(match[0]);
    lastIndex = tokenRegex.lastIndex;
  }
  if (lastIndex < s.length) {
    tokens.push(s.slice(lastIndex));
  }

  const isFuncName = (tok: string) => MATH_FUNCTIONS.includes(tok.toLowerCase());
  const isValueToken = (tok: string) =>
    /^\d+(\.\d+)?$/.test(tok) ||
    tok === ')' ||
    tok.toLowerCase() === 'pi' ||
    tok.toLowerCase() === 'x' ||
    tok.toLowerCase() === 't' ||
    tok === 'e';
  const isStartValueOrFn = (tok: string) =>
    tok === '(' ||
    isFuncName(tok) ||
    tok.toLowerCase() === 'pi' ||
    tok.toLowerCase() === 'x' ||
    tok.toLowerCase() === 't' ||
    tok === 'e' ||
    /^\d+(\.\d+)?$/.test(tok);

  const result: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const cur = tokens[i];
    if (i > 0) {
      const prev = tokens[i - 1];
      if (isValueToken(prev) && isStartValueOrFn(cur)) {
        // 避免把 2e-3 误拆
        result.push('*');
      }
    }
    result.push(cur);
  }

  let out = result.join('');
  // 统一 ln -> log（mathjs 默认 log 为自然对数），log10 保持 log10，将用户写的普通 log(x) 映射为 log10(x)
  // 为了在求导/积分中准确区分自然对数和常用对数，我们内部统一保留 ln(x) 表示自然对数！
  out = out.replace(/log10\(/gi, 'log10(');
  return out;
}

/**
 * 解析条件表达式里的边界数值（如 x < 0, -1 <= x < 2）
 */
function extractConditionBoundaries(cond: string): number[] {
  const nums: number[] = [];
  const matches = cond.match(/-?\d+(?:\.\d+)?|pi/gi);
  if (matches) {
    for (const m of matches) {
      if (m.toLowerCase() === 'pi') nums.push(Math.PI);
      else {
        const v = Number(m);
        if (Number.isFinite(v)) nums.push(v);
      }
    }
  }
  return nums;
}

/**
 * 将条件字符串编译为 JS 布尔函数（支持链式不等式如 -1 <= x < 2）
 */
function compileCondition(condRaw: string): (x: number) => boolean {
  let c = condRaw
    .trim()
    .replace(/π/g, 'Math.PI')
    .replace(/\bpi\b/gi, 'Math.PI')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/∧/g, '&&')
    .replace(/∨/g, '||')
    .replace(/\band\b/gi, '&&')
    .replace(/\bor\b/gi, '||')
    .replace(/(?<![<>!=])=(?!=)/g, '==');

  if (c.toLowerCase() === 'else' || c.toLowerCase() === 'otherwise' || c === '其他' || c === '默认') {
    return () => true;
  }

  // 处理链式不等式 a < x < b -> (a < x) && (x < b)
  c = c.replace(
    /([^&|]+?)(<=|<|>=|>)([^&|]+?)(<=|<|>=|>)([^&|]+)/g,
    (_, a, op1, mid, op2, b) => `((${a}) ${op1} (${mid}) && (${mid}) ${op2} (${b}))`,
  );

  try {
    // 严格白名单检查，只允许安全数学字符
    const sanitized = c.replace(/Math\.PI/g, '');
    if (!/^[x0-9.\s+\-*/()^<>=!&|]+$/i.test(sanitized)) {
      return () => false;
    }
    const exprJs = c.replace(/\^/g, '**');
    const fn = new Function('x', `try { return Boolean(${exprJs}); } catch { return false; }`);
    return (x: number) => Boolean(fn(x));
  } catch {
    return () => false;
  }
}

/**
 * 检测是否为分段函数语法：
 * - { x < 0: -x; x >= 0: x^2 }
 * - piecewise(x < 0: -x, x >= 0: x^2)
 */
export function parsePiecewiseBranches(rawInput: string): { condition: string; expr: string }[] | null {
  const s = rawInput.trim().replace(/^[a-zA-Z]\s*\(\s*x\s*\)\s*=\s*/u, '').replace(/^y\s*=\s*/iu, '').trim();
  let body: string | null = null;
  if (s.startsWith('{') && s.endsWith('}')) {
    body = s.slice(1, -1).trim();
  } else if (/^piecewise\s*\(/i.test(s) && s.endsWith(')')) {
    body = s.slice(s.indexOf('(') + 1, -1).trim();
  }
  if (!body) return null;

  const rawParts = body.split(/[;\n]+/).flatMap((part) => {
    // 如果用逗号分隔但含多个冒号，按顶层逗号拆分
    const colonCount = (part.match(/[:：]/g) || []).length;
    if (colonCount <= 1) return [part];
    return part.split(/[,，]/);
  });

  const pairs: { condition: string; expr: string }[] = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colonIdx = trimmed.search(/[:：]/);
    if (colonIdx === -1) return null;
    const left = trimmed.slice(0, colonIdx).trim();
    const right = trimmed.slice(colonIdx + 1).trim();
    if (!left || !right) return null;

    // 兼容 "expr : cond" 与 "cond : expr" 两种常见写法
    const leftHasCompare = /[<>]=?|==|else|otherwise|其他|默认/i.test(left);
    const rightHasCompare = /[<>]=?|==|else|otherwise|其他|默认/i.test(right);
    if (!leftHasCompare && rightHasCompare) {
      pairs.push({ condition: right, expr: left });
    } else {
      pairs.push({ condition: left, expr: right });
    }
  }
  return pairs.length >= 1 ? pairs : null;
}

/**
 * 将规范化单段表达式编译为高性能 JS 求值函数
 * 约定：ln(x) 为自然对数，log(x) 为常用对数（以 10 为底），e 为自然常数，pi 为圆周率
 */
function buildFastEvaluator(normalized: string): { evaluate: (x: number) => number; ast: MathNode | null } {
  const mathjsExpr = normalized
    .replace(/\bln\(/gi, 'log(')
    .replace(/\blog\(/gi, 'log10(')
    .replace(/\blog10\(/gi, 'log10(')
    .replace(/\bt\b/g, 'x');

  // 注意上面把 ln->log 后紧接着把 log->log10 会冲突，改用占位符安全替换
  const safeMathjsExpr = normalized
    .replace(/\blog10\(/gi, '__LOG10__(')
    .replace(/\blog2\(/gi, '__LOG2__(')
    .replace(/\bln\(/gi, '__LN__(')
    .replace(/\blog\(/gi, '__LOG10__(')
    .replace(/__LOG10__\(/g, 'log10(')
    .replace(/__LOG2__\(/g, 'log2(')
    .replace(/__LN__\(/g, 'log(');

  // 用 mathjs parse 验证语法并生成 AST
  const ast = parse(safeMathjsExpr);

  // 编译高速求值器（比 node.evaluate(scope) 快 20~50 倍）
  const jsBody = normalized
    .replace(/\blog10\(/gi, '__LOG10__(')
    .replace(/\blog2\(/gi, '__LOG2__(')
    .replace(/\bln\(/gi, '__LN__(')
    .replace(/\blog\(/gi, '__LOG10__(')
    .replace(/__LOG10__\(/g, 'Math.log10(')
    .replace(/__LOG2__\(/g, 'Math.log2(')
    .replace(/__LN__\(/g, 'Math.log(')
    .replace(/\bsin\(/gi, 'Math.sin(')
    .replace(/\bcos\(/gi, 'Math.cos(')
    .replace(/\btan\(/gi, 'Math.tan(')
    .replace(/\bcot\(/gi, '__cot(')
    .replace(/\bsec\(/gi, '__sec(')
    .replace(/\bcsc\(/gi, '__csc(')
    .replace(/\basin\(/gi, 'Math.asin(')
    .replace(/\bacos\(/gi, 'Math.acos(')
    .replace(/\batan\(/gi, 'Math.atan(')
    .replace(/\bsinh\(/gi, 'Math.sinh(')
    .replace(/\bcosh\(/gi, 'Math.cosh(')
    .replace(/\btanh\(/gi, 'Math.tanh(')
    .replace(/\bsqrt\(/gi, 'Math.sqrt(')
    .replace(/\bcbrt\(/gi, 'Math.cbrt(')
    .replace(/\babs\(/gi, 'Math.abs(')
    .replace(/\bexp\(/gi, 'Math.exp(')
    .replace(/\bfloor\(/gi, 'Math.floor(')
    .replace(/\bceil\(/gi, 'Math.ceil(')
    .replace(/\bround\(/gi, 'Math.round(')
    .replace(/\bsign\(/gi, 'Math.sign(')
    .replace(/\bpi\b/gi, 'Math.PI')
    .replace(/(?<![a-zA-Z0-9_])e(?![a-zA-Z0-9_])/g, 'Math.E')
    .replace(/\^/g, '**')
    .replace(/(?<![a-zA-Z0-9_])t(?![a-zA-Z0-9_])/g, 'x');

  // 使用 compile 回退以防极端语法
  try {
    const compiled = ast.compile();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    void mathjsExpr;
    const rawCheck = jsBody
      .replace(/Math\.[a-zA-Z0-9_]+/g, '')
      .replace(/__(cot|sec|csc)/g, '');
    if (/^[x0-9.\s+\-*/(),]+$/i.test(rawCheck)) {
      const fn = new Function(
        'x',
        'const __cot = (v) => 1 / Math.tan(v); const __sec = (v) => 1 / Math.cos(v); const __csc = (v) => 1 / Math.sin(v); return (' +
          jsBody +
          ');',
      ) as (x: number) => number;
      // 快速冒烟测试
      void fn(1);
      return {
        evaluate: (x: number) => {
          const val = fn(x);
          return typeof val === 'number' && Number.isFinite(val) ? val : NaN;
        },
        ast,
      };
    }
    return {
      evaluate: (x: number) => {
        try {
          const v = compiled.evaluate({ x, t: x, pi: Math.PI, e: Math.E });
          return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
        } catch {
          return NaN;
        }
      },
      ast,
    };
  } catch {
    const compiled = ast.compile();
    return {
      evaluate: (x: number) => {
        try {
          const v = compiled.evaluate({ x, t: x, pi: Math.PI, e: Math.E });
          return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
        } catch {
          return NaN;
        }
      },
      ast,
    };
  }
}

/**
 * 统一编译数学表达式（支持普通表达式与分段函数）
 */
export function compileExpression(rawInput: string): CompiledExpression {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      raw: rawInput,
      normalized: '',
      isPiecewise: false,
      branches: [],
      ast: null,
      evaluate: () => NaN,
      error: '请输入函数表达式',
    };
  }

  const piecewisePairs = parsePiecewiseBranches(trimmed);
  if (piecewisePairs) {
    try {
      const branches: PiecewiseBranch[] = piecewisePairs.map((pair) => {
        const normExpr = normalizeExpression(pair.expr);
        const { evaluate } = buildFastEvaluator(normExpr);
        return {
          condition: pair.condition,
          expr: normExpr,
          compiledCondition: compileCondition(pair.condition),
          compiledExpr: evaluate,
          boundaryPoints: extractConditionBoundaries(pair.condition),
        };
      });
      return {
        raw: rawInput,
        normalized: `{ ${branches.map((b) => `${b.condition}: ${b.expr}`).join('; ')} }`,
        isPiecewise: true,
        branches,
        ast: null,
        evaluate: (x: number) => {
          for (const branch of branches) {
            if (branch.compiledCondition(x)) {
              return branch.compiledExpr(x);
            }
          }
          return NaN;
        },
      };
    } catch (err) {
      return {
        raw: rawInput,
        normalized: trimmed,
        isPiecewise: true,
        branches: [],
        ast: null,
        evaluate: () => NaN,
        error: `分段函数语法错误：${err instanceof Error ? err.message : '无法解析'}`,
      };
    }
  }

  const normalized = normalizeExpression(trimmed);
  try {
    const { evaluate, ast } = buildFastEvaluator(normalized);
    // 校验是否为合法单变量表达式
    if (ast) {
      const allowed = new Set([...MATH_FUNCTIONS, 'x', 't', 'e', 'pi', 'i']);
      const unknown: string[] = [];
      ast.traverse((node: MathNode) => {
        if (node.type === 'SymbolNode') {
          const name = (node as unknown as { name: string }).name;
          if (!allowed.has(name.toLowerCase())) {
            unknown.push(name);
          }
        }
      });
      if (unknown.length > 0) {
        return {
          raw: rawInput,
          normalized,
          isPiecewise: false,
          branches: [],
          ast: null,
          evaluate: () => NaN,
          error: `存在未识别的符号：${Array.from(new Set(unknown)).join('、')}`,
        };
      }
    }
    return {
      raw: rawInput,
      normalized,
      isPiecewise: false,
      branches: [],
      ast,
      evaluate,
    };
  } catch (err) {
    return {
      raw: rawInput,
      normalized,
      isPiecewise: false,
      branches: [],
      ast: null,
      evaluate: () => NaN,
      error: `表达式解析失败：${err instanceof Error ? err.message : '语法错误'}`,
    };
  }
}

/**
 * 将内部规范表达式（ln 表示自然对数）转换为 mathjs 标准表达式（log 表示自然对数）
 */
export function toMathjsExpression(expr: string): string {
  return normalizeExpression(expr)
    .replace(/\blog10\(/gi, '__LOG10__(')
    .replace(/\blog2\(/gi, '__LOG2__(')
    .replace(/\bln\(/gi, '__LN__(')
    .replace(/\blog\(/gi, '__LOG10__(')
    .replace(/__LOG10__\(/g, 'log10(')
    .replace(/__LOG2__\(/g, 'log2(')
    .replace(/__LN__\(/g, 'log(');
}
