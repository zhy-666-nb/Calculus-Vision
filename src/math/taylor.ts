import type { TaylorCurveItem, TaylorResult, TaylorTerm } from '../types/calculus';
import { differentiateWithAbs } from './derivative';
import { compileExpression } from './expression';
import { formatNumber, toLatex } from './symbolic';

/** 泰勒多阶同图对比稳定青绿阶梯配色（最高阶/唯一阶固定使用主青翠色 #2dd4bf） */
export const TAYLOR_ORDER_COLORS = [
  '#2dd4bf', // 主青翠
  '#22d3ee', // 青蓝
  '#34d399', // 翡翠
  '#a3e635', // 青柠
  '#67e8f9', // 冰青
  '#5eead4', // 薄荷
];

/** 符号求导表达式最大允许长度（防止高阶膨胀卡死主线程） */
const MAX_SYMBOLIC_EXPR_LEN = 1800;

/** 计算最大公约数 */
function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/** 计算非负整数阶乘 */
function factorial(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

/**
 * 尝试将数值近似为小分子分母有理数（供精确泰勒系数展示）
 */
function approximateRational(val: number, maxDen = 120, tol = 1e-8): { num: number; den: number } | null {
  if (!Number.isFinite(val)) return null;
  if (Math.abs(val) < 1e-11) return { num: 0, den: 1 };
  const sign = val < 0 ? -1 : 1;
  const absVal = Math.abs(val);
  // 优先检查整数
  const nearestInt = Math.round(absVal);
  if (Math.abs(absVal - nearestInt) < tol) {
    return { num: sign * nearestInt, den: 1 };
  }
  // 有限范围连分数/分母扫描
  let bestNum = 0;
  let bestDen = 1;
  let bestErr = tol;
  for (let den = 2; den <= maxDen; den++) {
    const num = Math.round(absVal * den);
    if (num === 0) continue;
    const err = Math.abs(absVal - num / den);
    if (err < bestErr) {
      bestErr = err;
      const g = gcd(num, den);
      bestNum = sign * (num / g);
      bestDen = den / g;
      if (err < 1e-12) break;
    }
  }
  return bestNum !== 0 ? { num: bestNum, den: bestDen } : null;
}

/**
 * 结合 k! 将泰勒系数格式化为美观的文本与 LaTeX
 */
function formatTaylorCoefficient(
  derivAtCenter: number,
  order: number,
): { coef: number; text: string; latex: string; isRational: boolean } {
  const fact = factorial(order);
  const rawCoef = derivAtCenter / fact;
  if (Math.abs(rawCoef) < 1e-11) {
    return { coef: 0, text: '0', latex: '0', isRational: true };
  }

  // 优先把 f^(k)(x0) 识别为简单有理数，再除以 k! 并约分（对 sin/cos/exp/ln@1/1/(1-x) 极为精准）
  const dRat = approximateRational(derivAtCenter, 24, 1e-7);
  if (dRat) {
    const num = dRat.num;
    const den = dRat.den * fact;
    const g = gcd(num, den);
    const rn = num / g;
    const rd = den / g;
    if (rd === 1) {
      return { coef: rn, text: String(rn), latex: String(rn), isRational: true };
    }
    if (rd <= 1_000_000_000) {
      const signStr = rn < 0 ? '-' : '';
      return {
        coef: rn / rd,
        text: `${rn}/${rd}`,
        latex: `${signStr}\\frac{${Math.abs(rn)}}{${rd}}`,
        isRational: true,
      };
    }
  }

  // 兜底直接尝试有理化 rawCoef
  const cRat = approximateRational(rawCoef, 400, 1e-8);
  if (cRat && cRat.den === 1) {
    return { coef: cRat.num, text: String(cRat.num), latex: String(cRat.num), isRational: true };
  }

  const numText = formatNumber(rawCoef, 4);
  return { coef: rawCoef, text: numText, latex: numText, isRational: false };
}

/**
 * 格式化幂次因子：(x - x0)^k / (x + |x0|)^k / x^k
 */
function formatPowerFactor(
  center: number,
  order: number,
): { expr: string; latex: string } {
  if (order === 0) return { expr: '', latex: '' };
  const isZeroCenter = Math.abs(center) < 1e-9;
  if (isZeroCenter) {
    return {
      expr: order === 1 ? 'x' : `x^${order}`,
      latex: order === 1 ? 'x' : `x^{${order}}`,
    };
  }
  const cText = formatNumber(Math.abs(center), 3);
  const sign = center > 0 ? '-' : '+';
  const baseExpr = `(x ${sign} ${cText})`;
  const baseLatex = `(x ${sign} ${cText})`;
  return {
    expr: order === 1 ? baseExpr : `${baseExpr}^${order}`,
    latex: order === 1 ? baseLatex : `${baseLatex}^{${order}}`,
  };
}

/**
 * 使用 Horner 法则高速求值泰勒多项式（60 FPS 零分配）
 */
export function evaluateTaylorPolynomial(coefficients: number[], center: number, x: number): number {
  if (coefficients.length === 0) return 0;
  const dx = x - center;
  let acc = coefficients[coefficients.length - 1];
  for (let i = coefficients.length - 2; i >= 0; i--) {
    acc = acc * dx + coefficients[i];
  }
  return acc;
}

/**
 * 使用高阶中心差分估算第 k 阶导数值（仅在符号求导膨胀或受限时作为降级手段）
 */
function numericNthDerivative(evalFn: (x: number) => number, x0: number, order: number): number {
  if (order === 0) return evalFn(x0);
  // 根据阶数自适应步长以平衡截断误差与舍入误差
  const h = order <= 2 ? 1e-3 : order <= 4 ? 1e-2 : order <= 6 ? 4e-2 : 8e-2;
  // 对称中心差分：f^(n)(x0) ≈ h^-n * sum_{j=0}^n (-1)^(n-j) C(n,j) f(x0 + (j - n/2)h)
  let sum = 0;
  let binom = 1;
  for (let j = 0; j <= order; j++) {
    if (j > 0) binom = (binom * (order - j + 1)) / j;
    const x = x0 + (j - order / 2) * h;
    const y = evalFn(x);
    if (!Number.isFinite(y)) return NaN;
    const sign = (order - j) % 2 === 0 ? 1 : -1;
    sum += sign * binom * y;
  }
  return sum / h ** order;
}

/**
 * 检测展开点 x0 处是否存在尖点（不可导点，如 |x| 在 x=0 处）
 */
function hasSharpCuspAtCenter(evalFn: (x: number) => number, x0: number): boolean {
  const h = 1e-5;
  const y0 = evalFn(x0);
  const yR = evalFn(x0 + h);
  const yL = evalFn(x0 - h);
  if (!Number.isFinite(y0) || !Number.isFinite(yR) || !Number.isFinite(yL)) return false;
  const slopeR = (yR - y0) / h;
  const slopeL = (y0 - yL) / h;
  const diff = Math.abs(slopeR - slopeL);
  // 用更小步长二次确认，排除极陡但光滑的高曲率曲线
  const h2 = h * 0.1;
  const yR2 = evalFn(x0 + h2);
  const yL2 = evalFn(x0 - h2);
  if (!Number.isFinite(yR2) || !Number.isFinite(yL2)) return true;
  const slopeR2 = (yR2 - y0) / h2;
  const slopeL2 = (y0 - yL2) / h2;
  const diff2 = Math.abs(slopeR2 - slopeL2);
  return diff > 0.25 && diff2 > 0.25 && diff2 / Math.max(1e-6, diff) > 0.65;
}

/**
 * 计算函数在指定展开中心 x0 的泰勒展开多项式（0 ~ 12 阶）
 */
export function computeTaylorExpansion(rawExpr: string, center = 0, order = 5): TaylorResult {
  const safeOrder = Math.max(0, Math.min(12, Math.round(order)));
  const safeCenter = Number.isFinite(center) ? center : 0;
  const sourceLatex = toLatex(rawExpr);

  const emptyInvalid = (error: string): TaylorResult => ({
    sourceExpression: rawExpr,
    sourceLatex,
    center: safeCenter,
    order: safeOrder,
    terms: [],
    nonZeroTerms: [],
    coefficients: [],
    polynomialExpression: '',
    polynomialLatex: '',
    isValidAtCenter: false,
    error,
    maxErrorNearCenter: NaN,
  });

  const compiled = compileExpression(rawExpr);
  if (compiled.error) {
    return emptyInvalid(compiled.error);
  }

  const f0 = compiled.evaluate(safeCenter);
  if (!Number.isFinite(f0)) {
    return emptyInvalid(
      `函数在展开中心 x₀ = ${formatNumber(safeCenter, 3)} 处无定义或趋于无穷，请拖动中心点到定义域内。`,
    );
  }

  // 检测尖点（如 |x| 在 x=0 处不可导）
  if (safeOrder >= 1 && hasSharpCuspAtCenter(compiled.evaluate, safeCenter)) {
    return emptyInvalid(
      `函数在 x₀ = ${formatNumber(safeCenter, 3)} 处存在尖点，左右导数不相等，不可在该点进行泰勒展开。`,
    );
  }

  const terms: TaylorTerm[] = [];
  const coefficients: number[] = [];
  let currentExpr = compiled.normalized;
  let symbolicFailedAt: number | null = null;
  let usedNumericFallback = false;

  for (let k = 0; k <= safeOrder; k++) {
    let derivExpr = '';
    let derivLatex = '';
    let derivVal = NaN;

    if (k === 0) {
      derivExpr = compiled.normalized;
      derivLatex = sourceLatex;
      derivVal = f0;
    } else if (symbolicFailedAt === null) {
      try {
        if (currentExpr === '0' || currentExpr === '-0') {
          derivExpr = '0';
          derivLatex = '0';
          derivVal = 0;
        } else {
          const nextExpr = differentiateWithAbs(currentExpr);
          if (nextExpr.length > MAX_SYMBOLIC_EXPR_LEN) {
            symbolicFailedAt = k;
          } else {
            const dCompiled = compileExpression(nextExpr);
            if (dCompiled.error) {
              symbolicFailedAt = k;
            } else {
              const val = dCompiled.evaluate(safeCenter);
              if (!Number.isFinite(val)) {
                return emptyInvalid(
                  `第 ${k} 阶导数在 x₀ = ${formatNumber(safeCenter, 3)} 处不存在或趋于无穷，无法展开至 ${safeOrder} 阶。`,
                );
              }
              currentExpr = nextExpr;
              derivExpr = nextExpr;
              derivLatex = toLatex(nextExpr);
              derivVal = val;
            }
          }
        }
      } catch {
        symbolicFailedAt = k;
      }
    }

    // 若符号求导膨胀或受限，降级为高精度数值差分并如实注明
    if (symbolicFailedAt !== null) {
      usedNumericFallback = true;
      derivVal = numericNthDerivative(compiled.evaluate, safeCenter, k);
      if (!Number.isFinite(derivVal)) {
        return emptyInvalid(
          `第 ${k} 阶数值导数在 x₀ = ${formatNumber(safeCenter, 3)} 处发散，请降低阶数或移动中心点。`,
        );
      }
      derivExpr = `f^{(${k})}(x) (数值)`;
      derivLatex = `f^{(${k})}(${formatNumber(safeCenter, 2)}) \\approx ${formatNumber(derivVal, 4)}`;
    }

    if (Math.abs(derivVal) < 1e-11) derivVal = 0;

    const { coef, text: coefText, latex: coefLatex } = formatTaylorCoefficient(derivVal, k);
    coefficients.push(coef);

    const power = formatPowerFactor(safeCenter, k);
    let termLatex = '0';
    if (coef !== 0) {
      if (k === 0) {
        termLatex = coefLatex;
      } else if (Math.abs(coef - 1) < 1e-11) {
        termLatex = power.latex;
      } else if (Math.abs(coef + 1) < 1e-11) {
        termLatex = `-${power.latex}`;
      } else {
        termLatex = `${coefLatex}${power.latex}`;
      }
    }

    terms.push({
      order: k,
      derivativeExpr: derivExpr,
      derivativeLatex: derivLatex,
      derivativeAtCenter: derivVal,
      coefficient: coef,
      coefficientText: coefText,
      coefficientLatex: coefLatex,
      termLatex,
    });
  }

  const nonZeroTerms = terms.filter((t) => Math.abs(t.coefficient) >= 1e-11);
  const { polynomialLatex, polynomialExpression } = buildPolynomialStrings(nonZeroTerms, safeCenter);
  const maxErr = estimateMaxErrorNearCenter(compiled.evaluate, coefficients, safeCenter);

  return {
    sourceExpression: rawExpr,
    sourceLatex,
    center: safeCenter,
    order: safeOrder,
    terms,
    nonZeroTerms,
    coefficients,
    polynomialExpression,
    polynomialLatex,
    isValidAtCenter: true,
    note: usedNumericFallback
      ? `第 ${symbolicFailedAt} 阶起符号表达式较长，已自动切换为高精度数值差分求导。`
      : undefined,
    maxErrorNearCenter: maxErr,
  };
}

/**
 * 由非零泰勒项组装可编译表达式与 LaTeX 字符串
 */
function buildPolynomialStrings(
  nonZeroTerms: TaylorTerm[],
  center: number,
): { polynomialLatex: string; polynomialExpression: string } {
  if (nonZeroTerms.length === 0) {
    return { polynomialLatex: '0', polynomialExpression: '0' };
  }
  const latexParts: string[] = [];
  const exprParts: string[] = [];
  nonZeroTerms.forEach((t, idx) => {
    const isNeg = t.coefficient < 0;
    const absCoef = Math.abs(t.coefficient);
    const absLatexCoef = t.coefficientLatex.startsWith('-') ? t.coefficientLatex.slice(1) : t.coefficientLatex;
    const absExprCoef = t.coefficientText.startsWith('-') ? t.coefficientText.slice(1) : t.coefficientText;
    const power = formatPowerFactor(center, t.order);

    let pieceLatex: string;
    let pieceExpr: string;
    if (t.order === 0) {
      pieceLatex = absLatexCoef;
      pieceExpr = absExprCoef;
    } else if (Math.abs(absCoef - 1) < 1e-11) {
      pieceLatex = power.latex;
      pieceExpr = power.expr;
    } else {
      pieceLatex = `${absLatexCoef}${power.latex}`;
      pieceExpr = `(${absExprCoef})*${power.expr}`;
    }

    if (idx === 0) {
      latexParts.push(isNeg ? `-${pieceLatex}` : pieceLatex);
      exprParts.push(isNeg ? `-${pieceExpr}` : pieceExpr);
    } else {
      latexParts.push(isNeg ? `- ${pieceLatex}` : `+ ${pieceLatex}`);
      exprParts.push(isNeg ? `- ${pieceExpr}` : `+ ${pieceExpr}`);
    }
  });
  return {
    polynomialLatex: latexParts.join(' '),
    polynomialExpression: exprParts.join(' '),
  };
}

/**
 * 估算泰勒多项式在 [x0 - 1, x0 + 1] 区间上的最大逼近误差（41 点抽样）
 */
function estimateMaxErrorNearCenter(
  evalFn: (x: number) => number,
  coefficients: number[],
  center: number,
): number {
  let maxErr = 0;
  let validSamples = 0;
  for (let i = 0; i <= 40; i++) {
    const x = center - 1 + (2 * i) / 40;
    const fx = evalFn(x);
    const tx = evaluateTaylorPolynomial(coefficients, center, x);
    if (Number.isFinite(fx) && Number.isFinite(tx)) {
      maxErr = Math.max(maxErr, Math.abs(fx - tx));
      validSamples++;
    }
  }
  return validSamples > 0 ? maxErr : NaN;
}

/**
 * 从高阶泰勒展开结果中切片出目标阶次的结果（避免重复符号求导）
 */
export function sliceTaylorResult(fullRes: TaylorResult, targetOrder: number): TaylorResult {
  const safeTarget = Math.max(0, Math.min(fullRes.order, Math.round(targetOrder)));
  if (!fullRes.isValidAtCenter) {
    return { ...fullRes, order: safeTarget };
  }
  const terms = fullRes.terms.slice(0, safeTarget + 1);
  const coefficients = fullRes.coefficients.slice(0, safeTarget + 1);
  const nonZeroTerms = terms.filter((t) => Math.abs(t.coefficient) >= 1e-11);
  const { polynomialLatex, polynomialExpression } = buildPolynomialStrings(nonZeroTerms, fullRes.center);
  const compiled = compileExpression(fullRes.sourceExpression);
  const maxErr = compiled.error
    ? NaN
    : estimateMaxErrorNearCenter(compiled.evaluate, coefficients, fullRes.center);

  return {
    sourceExpression: fullRes.sourceExpression,
    sourceLatex: fullRes.sourceLatex,
    center: fullRes.center,
    order: safeTarget,
    terms,
    nonZeroTerms,
    coefficients,
    polynomialExpression,
    polynomialLatex,
    isValidAtCenter: true,
    note: fullRes.note,
    maxErrorNearCenter: maxErr,
  };
}

/**
 * 一次符号求导并切片生成多阶泰勒对比曲线列表（供同屏多阶对比渲染）
 */
export function computeTaylorMultiOrders(
  rawExpr: string,
  center: number,
  orders: number[],
): TaylorCurveItem[] {
  const normalizedOrders = Array.from(
    new Set(
      orders
        .map((n) => Math.round(n))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= 12),
    ),
  ).sort((a, b) => a - b);

  if (normalizedOrders.length === 0) return [];
  const maxOrder = normalizedOrders[normalizedOrders.length - 1];
  const fullRes = computeTaylorExpansion(rawExpr, center, maxOrder);

  return normalizedOrders.map((ord, idx) => {
    const isHighest = ord === maxOrder;
    // 最高阶/唯一阶固定分配主青翠色 #2dd4bf，其余对比阶循环分配阶梯青绿系
    const color = isHighest
      ? TAYLOR_ORDER_COLORS[0]
      : TAYLOR_ORDER_COLORS[(idx % (TAYLOR_ORDER_COLORS.length - 1)) + 1];
    return {
      order: ord,
      color,
      result: ord === maxOrder ? fullRes : sliceTaylorResult(fullRes, ord),
    };
  });
}
