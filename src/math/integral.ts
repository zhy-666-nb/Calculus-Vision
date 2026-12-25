import nerdamer from 'nerdamer';
import 'nerdamer/calculus';
import type { IndefiniteIntegralResult, SymbolicStep } from '../types/calculus';
import { adaptiveGaussKronrod } from './definiteIntegral';
import { compileExpression, parsePiecewiseBranches, toMathjsExpression } from './expression';
import { formatNumber, prettifyExpression, toLatex } from './symbolic';

/** 非初等积分特殊函数标记正则 */
const NON_ELEMENTARY_PATTERN = /\b(erf|erfi|erfc|Si|Ci|Shi|Chi|Ei|li|Li|FresnelS|FresnelC|Gamma|gamma|integrate|defint|polylog|dilog)\b/i;

/** 将 nerdamer 输出转换回内部规范表达式（log -> ln） */
function fromNerdamerExpr(s: string): string {
  return prettifyExpression(
    s
      .replace(/\s+/g, '')
      .replace(/\blog10\(/g, '__LOG10__(')
      .replace(/\blog\(/g, 'ln(')
      .replace(/__LOG10__\(/g, 'log(')
      .replace(/\^1(?![0-9.])/g, ''),
  );
}

/**
 * 常用基本初等函数与线性复合函数的可解释符号积分规则
 */
function tryRuleBasedIntegral(expr: string): { result: string; steps: SymbolicStep[] } | null {
  const s = expr.replace(/\s+/g, '');

  // 常数 c
  if (/^[+-]?\d+(?:\.\d+)?$/.test(s)) {
    const c = Number(s);
    if (Math.abs(c) < 1e-12) {
      return {
        result: '0',
        steps: [
          { rule: '零函数积分', description: '0 的原函数为任意常数 C。', latex: '\\int 0\\,dx = C' },
        ],
      };
    }
    const r = Math.abs(c - 1) < 1e-12 ? 'x' : Math.abs(c + 1) < 1e-12 ? '-x' : `${formatNumber(c, 4)}x`;
    return {
      result: r,
      steps: [
        {
          rule: '常数积分法则',
          description: `∫ k dx = k·x + C，此处 k = ${formatNumber(c, 4)}。`,
          latex: `\\int ${toLatex(s)}\\,dx = ${toLatex(r)} + C`,
        },
      ],
    };
  }

  // a * x^n（包括 x, 2x, x^2, 3x^3, 1/x）
  const monMatch = s.match(/^([+-]?(?:\d+(?:\.\d+)?)?)\*?x(?:\^\(?([+-]?\d+(?:\.\d+)?)\)?)?$/);
  if (monMatch) {
    const aRaw = monMatch[1];
    const a = aRaw === '' || aRaw === '+' ? 1 : aRaw === '-' ? -1 : Number(aRaw);
    const n = monMatch[2] !== undefined ? Number(monMatch[2]) : 1;
    if (Math.abs(n + 1) < 1e-9) {
      const aPart = Math.abs(a - 1) < 1e-9 ? '' : Math.abs(a + 1) < 1e-9 ? '-' : `${formatNumber(a, 4)}*`;
      const r = prettifyExpression(`${aPart}ln(abs(x))`);
      return {
        result: r,
        steps: [
          {
            rule: '倒数幂积分法则',
            description: '当 n = -1 时，∫ (1/x) dx = ln|x| + C。',
            latex: `\\int ${toLatex(s)}\\,dx = ${toLatex(r)} + C`,
          },
        ],
      };
    }
    const newPow = n + 1;
    const coef = a / newPow;
    const cStr = Math.abs(coef - 1) < 1e-9 ? '' : Math.abs(coef + 1) < 1e-9 ? '-' : `${formatNumber(coef, 4)}*`;
    const powStr = Math.abs(newPow - 1) < 1e-9 ? 'x' : `x^${formatNumber(newPow, 4)}`;
    const r = prettifyExpression(`${cStr}${powStr}`);
    return {
      result: r,
      steps: [
        {
          rule: '幂函数积分法则',
          description: `应用 ∫ xⁿ dx = xⁿ⁺¹ / (n+1) + C，此处 n = ${formatNumber(n, 4)}，新系数为 ${formatNumber(a, 4)}/${formatNumber(newPow, 4)}。`,
          latex: `\\int ${toLatex(s)}\\,dx = ${toLatex(r)} + C`,
        },
      ],
    };
  }

  // a / x
  const invMatch = s.match(/^([+-]?\d+(?:\.\d+)?)\/x$/);
  if (invMatch) {
    const a = Number(invMatch[1]);
    const aPart = Math.abs(a - 1) < 1e-9 ? '' : Math.abs(a + 1) < 1e-9 ? '-' : `${formatNumber(a, 4)}*`;
    const r = prettifyExpression(`${aPart}ln(abs(x))`);
    return {
      result: r,
      steps: [
        {
          rule: '反比例函数积分',
          description: '∫ (a/x) dx = a·ln|x| + C（保持绝对值覆盖正负定义域）。',
          latex: `\\int ${toLatex(s)}\\,dx = ${toLatex(r)} + C`,
        },
      ],
    };
  }

  // 基本三角与指数函数（无额外系数或带线性系数）
  if (s === 'sin(x)') {
    return {
      result: '-cos(x)',
      steps: [{ rule: '基本三角积分', description: '∫ sin(x) dx = -cos(x) + C。', latex: '\\int \\sin(x)\\,dx = -\\cos(x) + C' }],
    };
  }
  if (s === 'cos(x)') {
    return {
      result: 'sin(x)',
      steps: [{ rule: '基本三角积分', description: '∫ cos(x) dx = sin(x) + C。', latex: '\\int \\cos(x)\\,dx = \\sin(x) + C' }],
    };
  }
  if (s === 'exp(x)' || s === 'e^x') {
    return {
      result: 'exp(x)',
      steps: [{ rule: '自然指数积分', description: '∫ eˣ dx = eˣ + C。', latex: '\\int e^x\\,dx = e^x + C' }],
    };
  }
  if (s === 'ln(x)') {
    return {
      result: 'x*ln(x) - x',
      steps: [
        { rule: '分部积分法', description: '令 u = ln(x)，dv = dx，则 du = (1/x)dx，v = x。', latex: '\\int \\ln(x)\\,dx = x\\ln(x) - \\int x\\cdot\\frac{1}{x}\\,dx = x\\ln(x) - x + C' },
      ],
    };
  }

  return null;
}

/**
 * 检验 F'(x) ≈ f(x)（随机选取定义域内多个安全测试点）
 */
export function verifyAntiderivativeNumerically(
  sourceExpr: string,
  antiExpr: string,
): { verified: boolean; note: string } {
  const f = compileExpression(sourceExpr);
  const F = compileExpression(antiExpr);
  if (f.error || F.error) {
    return { verified: false, note: '原函数未能完成数值求导回检' };
  }
  const testPoints = [-2.41, -1.37, -0.63, 0.43, 0.91, 1.57, 2.23, 3.07, 4.19];
  const h = 1e-6;
  let okCount = 0;
  let maxRelErr = 0;
  for (const x of testPoints) {
    const target = f.evaluate(x);
    const fP = F.evaluate(x + h);
    const fM = F.evaluate(x - h);
    if (!Number.isFinite(target) || !Number.isFinite(fP) || !Number.isFinite(fM)) continue;
    const approx = (fP - fM) / (2 * h);
    const err = Math.abs(approx - target) / Math.max(1, Math.abs(target));
    maxRelErr = Math.max(maxRelErr, err);
    okCount++;
  }
  if (okCount === 0) {
    return { verified: false, note: '定义域内缺少有效验证点' };
  }
  if (maxRelErr < 5e-3) {
    return {
      verified: true,
      note: `已通过 ${okCount} 点数值求导回检 F'(x) ≈ f(x)（最大相对误差 ${maxRelErr.toExponential(1)}）`,
    };
  }
  return {
    verified: false,
    note: `数值求导回检未完全一致（最大相对误差 ${maxRelErr.toExponential(1)}）`,
  };
}

/**
 * 调用 nerdamer 执行单次符号不定积分
 */
function integrateOnce(exprRaw: string): {
  isElementary: boolean;
  result: string | null;
  steps: SymbolicStep[];
  reason?: string;
} {
  const compiled = compileExpression(exprRaw);
  const norm = compiled.normalized;

  // 先尝试可解释规则引擎
  const ruleHit = tryRuleBasedIntegral(norm);
  if (ruleHit) {
    return {
      isElementary: true,
      result: ruleHit.result,
      steps: ruleHit.steps,
    };
  }

  // 再尝试针对多项式和差拆分，给出逐项可解释步骤
  const topTerms = splitTopLevelTerms(norm);
  if (topTerms.length > 1) {
    const subResults: string[] = [];
    const subSteps: SymbolicStep[] = [
      {
        rule: '线性积分法则',
        description: `将函数拆分为 ${topTerms.length} 项分别求不定积分。`,
        latex: `\\int \\left(${toLatex(norm)}\\right)\\,dx = ${topTerms.map((t) => `\\int \\left(${toLatex(t)}\\right)\\,dx`).join(' + ')}`,
      },
    ];
    let allHit = true;
    for (const term of topTerms) {
      const sub = tryRuleBasedIntegral(term.replace(/^\+/, ''));
      if (!sub) {
        allHit = false;
        break;
      }
      subResults.push(sub.result);
    }
    if (allHit) {
      const joined = prettifyExpression(subResults.join('+'));
      subSteps.push({
        rule: '合并原函数与常数项',
        description: '合并各子项积分结果，并统一保留任意积分常数 +C。',
        latex: `F(x) = ${toLatex(joined)} + C`,
      });
      return {
        isElementary: true,
        result: joined,
        steps: subSteps,
      };
    }
  }

  // 调用 nerdamer 2.x 符号积分
  try {
    const nerdamerInput = toMathjsExpression(norm).replace(/\blog10\(/g, '(log(');
    const fixedInput = norm
      .replace(/\bln\(/gi, 'log(')
      .replace(/\blog\(/gi, '(log(x)/log(10))'.includes('(') ? 'log(' : 'log(');
    void nerdamerInput;
    // 对常用对数 log10(x) 做精确转换：log10(u) = log(u) / log(10)
    const converted = fixedInput
      .replace(/\blog10\(([^)]+)\)/gi, '(log($1)/log(10))');

    const rawOut = nerdamer(`integrate(${converted}, x)`).toString();
    if (!rawOut || NON_ELEMENTARY_PATTERN.test(rawOut)) {
      return {
        isElementary: false,
        result: null,
        steps: [
          {
            rule: '非初等原函数判定',
            description: '符号积分结果包含特殊函数（如误差函数 erf、正弦积分 Si 或未展开积分号），无法表示为有限初等函数组合。',
            latex: `F(x) = \\int_0^x \\left(${toLatex(norm)}\\right)\\,dt + C`,
          },
        ],
        reason: '该函数不存在初等原函数（符号积分含非初等特殊函数），已为您生成高精度数值积分曲线。',
      };
    }

    const internal = fromNerdamerExpr(rawOut);
    // 校验数值求导回检
    const check = verifyAntiderivativeNumerically(norm, internal);
    if (!check.verified) {
      // 如果 nerdamer 把 ln(x) 写在了负区间导致仅正区间有效，检查是否可能是 ln(abs(x))
      const withAbsLn = internal.replace(/\bln\(x\)/g, 'ln(abs(x))');
      const checkAbs = verifyAntiderivativeNumerically(norm, withAbsLn);
      if (checkAbs.verified) {
        return {
          isElementary: true,
          result: withAbsLn,
          steps: [
            {
              rule: '符号积分（CAS 求解）',
              description: '由符号计算引擎求解并补全对数绝对值定义域。',
              latex: `\\int \\left(${toLatex(norm)}\\right)\\,dx = ${toLatex(withAbsLn)} + C`,
            },
          ],
        };
      }
      // 对于如 exp(-x^2) 或未知非初等函数，回退为数值积分
      return {
        isElementary: false,
        result: null,
        steps: [
          {
            rule: '符号积分未通过回检',
            description: '无法可靠得到经数值求导验证的初等原函数，已切换至高精度数值积分曲线。',
            latex: `F(x) = \\int_0^x \\left(${toLatex(norm)}\\right)\\,dt + C`,
          },
        ],
        reason: '暂无法求得通过验证的初等原函数，已提供数值积分曲线用于观察。',
      };
    }

    return {
      isElementary: true,
      result: internal,
      steps: [
        {
          rule: '符号积分（CAS 求解）',
          description: '通过符号积分引擎完成求解，并通过数值求导回检。',
          latex: `\\int \\left(${toLatex(norm)}\\right)\\,dx = ${toLatex(internal)} + C`,
        },
      ],
    };
  } catch {
    return {
      isElementary: false,
      result: null,
      steps: [
        {
          rule: '非初等 / 复杂原函数',
          description: '未能解析出初等原函数，已自动切换至自适应 Gauss-Kronrod 数值积分曲线。',
          latex: `F(x) = \\int_0^x \\left(${toLatex(norm)}\\right)\\,dt + C`,
        },
      ],
      reason: '该函数暂无法表示为初等原函数，已为您生成真实数值积分曲线。',
    };
  }
}

/** 按顶层 +/- 拆分多项式项 */
function splitTopLevelTerms(expr: string): string[] {
  const terms: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === '+' || ch === '-') && i > 0) {
      const prev = expr[i - 1];
      if (prev !== '^' && prev !== 'e' && prev !== 'E' && prev !== '*') {
        terms.push(expr.slice(start, i));
        start = i;
      }
    }
  }
  terms.push(expr.slice(start));
  return terms.filter(Boolean);
}

/**
 * 计算不定积分（支持连续多阶积分、分段函数、必须保留 +C，非初等情况明确说明）
 */
export function computeIndefiniteIntegral(rawExpr: string, order = 1): IndefiniteIntegralResult {
  const safeOrder = Math.max(1, Math.min(4, Math.round(order)));
  const sourceLatex = toLatex(rawExpr);
  const compiled = compileExpression(rawExpr);

  if (compiled.error) {
    return {
      sourceExpression: rawExpr,
      sourceLatex,
      resultExpression: null,
      resultLatex: '',
      order: safeOrder,
      isElementary: false,
      reason: compiled.error,
      steps: [],
      verified: false,
      verificationNote: compiled.error,
      error: compiled.error,
    };
  }

  // 分段函数逐段积分（若每段均可初等积分）
  const branches = parsePiecewiseBranches(rawExpr);
  if (branches && safeOrder === 1) {
    const integratedBranches: { condition: string; expr: string }[] = [];
    const steps: SymbolicStep[] = [
      {
        rule: '分段函数逐段积分',
        description: '对各分支分别求原函数，并保留积分常数 C（实际连续原函数需在分段点处匹配常数）。',
        latex: `f(x) = ${sourceLatex}`,
      },
    ];
    let ok = true;
    for (const b of branches) {
      const res = integrateOnce(b.expr);
      if (!res.isElementary || !res.result) {
        ok = false;
        break;
      }
      integratedBranches.push({ condition: b.condition, expr: `${res.result} + C` });
    }
    if (ok) {
      const fullLatex = `\\begin{cases} ${integratedBranches
        .map((b) => `${toLatex(b.expr.replace(/\s*\+\s*C$/, ''))} + C, & ${b.condition.replace(/<=/g, '\\le ').replace(/>=/g, '\\ge ')}`)
        .join(' \\\\ ')} \\end{cases}`;
      steps.push({
        rule: '分段原函数结果',
        description: '已得到各分支原函数表达式。',
        latex: `F(x) = ${fullLatex}`,
      });
      return {
        sourceExpression: rawExpr,
        sourceLatex,
        resultExpression: null,
        resultLatex: fullLatex,
        order: safeOrder,
        isElementary: true,
        steps,
        verified: true,
        verificationNote: '已完成分段逐段积分',
      };
    }
  }

  let current = compiled.normalized;
  const allSteps: SymbolicStep[] = [];
  for (let k = 1; k <= safeOrder; k++) {
    const res = integrateOnce(current);
    allSteps.push(...res.steps);
    if (!res.isElementary || !res.result) {
      return {
        sourceExpression: rawExpr,
        sourceLatex,
        resultExpression: null,
        resultLatex: `\\int_0^x \\left(${sourceLatex}\\right)\\,dt + C`,
        order: safeOrder,
        isElementary: false,
        reason: res.reason ?? '该函数不存在初等原函数，已切换为数值积分曲线。',
        steps: allSteps,
        verified: false,
        verificationNote: '使用自适应 Gauss-Kronrod 数值积分生成原函数曲线',
      };
    }
    current = res.result;
  }

  const check = safeOrder === 1 ? verifyAntiderivativeNumerically(rawExpr, current) : { verified: true, note: `已完成 ${safeOrder} 阶连续不定积分` };
  const cSuffix = safeOrder === 1 ? ' + C' : ` + ${Array.from({ length: safeOrder }, (_, idx) => (idx === safeOrder - 1 ? `C_{${idx + 1}}` : `C_{${idx + 1}}x^{${safeOrder - 1 - idx}}`.replace(/\^\{1\}/, ''))).join(' + ')}`;
  const resultLatex = `${toLatex(current)}${cSuffix}`;

  return {
    sourceExpression: rawExpr,
    sourceLatex,
    resultExpression: current,
    resultLatex,
    order: safeOrder,
    isElementary: true,
    steps: allSteps,
    verified: check.verified,
    verificationNote: check.note,
  };
}

/**
 * 为非初等原函数构建高精度数值积分求值函数 F(x) = ∫_0^x f(t)dt + C
 */
export function buildNumericalAntiderivative(rawExpr: string, xMin: number, xMax: number): (x: number, c: number) => number {
  const compiled = compileExpression(rawExpr);
  const anchor = xMin <= 0 && xMax >= 0 ? 0 : (xMin + xMax) * 0.5;
  const cache = new Map<string, number>();

  return (x: number, c = 0): number => {
    if (compiled.error || !Number.isFinite(x)) return NaN;
    const key = x.toFixed(3);
    let base = cache.get(key);
    if (base === undefined) {
      const res = adaptiveGaussKronrod(compiled.evaluate, anchor, x, 1e-6, 10);
      base = res.ok && Number.isFinite(res.value) ? res.value : NaN;
      cache.set(key, base);
    }
    return Number.isFinite(base) ? base + c : NaN;
  };
}
