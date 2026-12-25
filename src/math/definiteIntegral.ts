import type { DefiniteIntegralResult } from '../types/calculus';
import { compileExpression, type CompiledExpression } from './expression';
import { detectAsymptotesAndBoundaries } from './domain';
import { formatExactValue, formatNumber, toLatex } from './symbolic';

/** 15 点 Gauss-Kronrod 节点与权重（在 [-1, 1] 上） */
const GK_X = [
  -0.9914553711208126, -0.9491079123427585, -0.8648644233597691,
  -0.7415311855993944, -0.5860872354676911, -0.4058451513773972,
  -0.2077849550078985, 0.0,
  0.2077849550078985, 0.4058451513773972, 0.5860872354676911,
  0.7415311855993944, 0.8648644233597691, 0.9491079123427585,
  0.9914553711208126,
];

const GK_W = [
  0.0229353220105292, 0.0630920926299785, 0.1047900103222502,
  0.1406532597155259, 0.1690047266392679, 0.1903505780647854,
  0.2044329400752989, 0.2094821410847278,
  0.2044329400752989, 0.1903505780647854, 0.1690047266392679,
  0.1406532597155259, 0.1047900103222502, 0.0630920926299785,
  0.0229353220105292,
];

/** 嵌套的 7 点 Gauss 权重（对应奇数索引 1,3,5,7,9,11,13） */
const G7_W = [
  0.1294849661688697, 0.2797053914892767, 0.3818300505051189,
  0.4179591836734694,
  0.3818300505051189, 0.2797053914892767, 0.1294849661688697,
];

function gk15Panel(fn: (x: number) => number, a: number, b: number): { q: number; err: number; ok: boolean } {
  const half = (b - a) * 0.5;
  const mid = (a + b) * 0.5;
  let q15 = 0;
  let q7 = 0;
  let gIdx = 0;
  for (let i = 0; i < 15; i++) {
    const x = mid + half * GK_X[i];
    const y = fn(x);
    if (!Number.isFinite(y)) {
      return { q: NaN, err: Infinity, ok: false };
    }
    q15 += GK_W[i] * y;
    if (i % 2 === 1) {
      q7 += G7_W[gIdx++] * y;
    }
  }
  const res15 = q15 * half;
  const res7 = q7 * half;
  return { q: res15, err: Math.abs(res15 - res7), ok: Number.isFinite(res15) };
}

/**
 * 自适应 15 点 Gauss-Kronrod 数值积分
 */
export function adaptiveGaussKronrod(
  fn: (x: number) => number,
  a: number,
  b: number,
  tol = 1e-11,
  maxDepth = 14,
): { value: number; error: number; ok: boolean } {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return { value: NaN, error: Infinity, ok: false };
  }
  if (Math.abs(b - a) < 1e-14) {
    return { value: 0, error: 0, ok: true };
  }
  const sign = b >= a ? 1 : -1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);

  const recurse = (l: number, r: number, localTol: number, depth: number): { value: number; error: number; ok: boolean } => {
    const panel = gk15Panel(fn, l, r);
    if (!panel.ok) {
      if (depth >= 8 || r - l < 1e-10) {
        return { value: NaN, error: Infinity, ok: false };
      }
      const m = (l + r) * 0.5;
      const left = recurse(l, m, localTol * 0.5, depth + 1);
      const right = recurse(m, r, localTol * 0.5, depth + 1);
      return { value: left.value + right.value, error: left.error + right.error, ok: left.ok && right.ok };
    }
    if (panel.err <= Math.max(localTol, Math.abs(panel.q) * 1e-12) || depth >= maxDepth || r - l < 1e-12) {
      return { value: panel.q, error: panel.err, ok: true };
    }
    const m = (l + r) * 0.5;
    const left = recurse(l, m, localTol * 0.5, depth + 1);
    const right = recurse(m, r, localTol * 0.5, depth + 1);
    if (!left.ok || !right.ok) {
      return { value: NaN, error: Infinity, ok: false };
    }
    return { value: left.value + right.value, error: left.error + right.error, ok: true };
  };

  const out = recurse(lo, hi, tol, 0);
  return { value: sign * out.value, error: out.error, ok: out.ok };
}

/**
 * 在 [lo, hi] 内精确查找函数变号零点（二分法精化至 1e-11）
 */
function findZeroCrossings(fn: (x: number) => number, lo: number, hi: number, scanPoints = 320): number[] {
  const zeros: number[] = [];
  const dx = (hi - lo) / scanPoints;
  let prevX = lo;
  let prevY = fn(lo);

  for (let i = 1; i <= scanPoints; i++) {
    const x = i === scanPoints ? hi : lo + i * dx;
    const y = fn(x);
    if (Number.isFinite(prevY) && Number.isFinite(y)) {
      if (Math.abs(y) < 1e-12 && x > lo + 1e-9 && x < hi - 1e-9) {
        if (!zeros.some((z) => Math.abs(z - x) < 1e-5)) {
          zeros.push(x);
        }
      } else if (prevY * y < 0) {
        // 确认不是极点跳变
        const midTest = fn((prevX + x) * 0.5);
        if (Number.isFinite(midTest) && Math.abs(midTest) <= Math.max(Math.abs(prevY), Math.abs(y)) * 1.5 + 1) {
          let l = prevX;
          let r = x;
          let yl = prevY;
          for (let iter = 0; iter < 42; iter++) {
            const m = (l + r) * 0.5;
            const ym = fn(m);
            if (!Number.isFinite(ym)) break;
            if (Math.abs(ym) < 1e-13 || r - l < 1e-11) {
              l = m;
              r = m;
              break;
            }
            if (yl * ym <= 0) {
              r = m;
            } else {
              l = m;
              yl = ym;
            }
          }
          const root = (l + r) * 0.5;
          if (Math.abs(fn(root)) < 1e-4 && root > lo + 1e-9 && root < hi - 1e-9) {
            if (!zeros.some((z) => Math.abs(z - root) < 1e-5)) {
              zeros.push(root);
            }
          }
        }
      }
    }
    prevX = x;
    prevY = y;
  }

  return zeros.sort((u, v) => u - v);
}

/**
 * 检测区间 [lo, hi] 内是否存在不可积的奇点/定义域缺失
 */
function checkIntervalSingularity(compiled: CompiledExpression, lo: number, hi: number): string | null {
  const known = detectAsymptotesAndBoundaries(compiled, lo, hi);
  for (const pt of known) {
    if (pt.type === 'pole' && pt.x >= lo - 1e-9 && pt.x <= hi + 1e-9) {
      // 检查端点处是否是无害的对数边界还是发散极点
      const eps = Math.min(1e-5, (hi - lo) * 1e-4);
      const valL = pt.x - eps >= lo ? Math.abs(compiled.evaluate(pt.x - eps)) : 0;
      const valR = pt.x + eps <= hi ? Math.abs(compiled.evaluate(pt.x + eps)) : 0;
      if (!Number.isFinite(valL) || !Number.isFinite(valR) || Math.max(valL, valR) > 1e3) {
        return `区间 [${formatNumber(lo, 3)}, ${formatNumber(hi, 3)}] 在 x ≈ ${formatNumber(pt.x, 4)} 处存在${pt.note ?? '奇点/渐近线'}，定积分可能发散。`;
      }
    }
  }

  // 采样检测是否包含大量无定义点（例如 sqrt(x) 在负数区间）
  let invalidCount = 0;
  const checks = 120;
  for (let i = 1; i < checks; i++) {
    const x = lo + ((hi - lo) * i) / checks;
    const y = compiled.evaluate(x);
    if (!Number.isFinite(y)) invalidCount++;
    else if (Math.abs(y) > 1e7) {
      return `区间 [${formatNumber(lo, 3)}, ${formatNumber(hi, 3)}] 内在 x ≈ ${formatNumber(x, 4)} 处函数值发散。`;
    }
  }
  if (invalidCount > 0) {
    return `区间 [${formatNumber(lo, 3)}, ${formatNumber(hi, 3)}] 包含无定义区域（${invalidCount}/${checks - 1} 采样点无定义）。`;
  }
  return null;
}

/**
 * 计算定积分：严格区分带符号积分与实际几何面积，并分离 x 轴上下正负贡献
 */
export function computeDefiniteIntegral(
  exprOrCompiled: string | CompiledExpression,
  a: number,
  b: number,
): DefiniteIntegralResult {
  const compiled = typeof exprOrCompiled === 'string' ? compileExpression(exprOrCompiled) : exprOrCompiled;
  const exprStr = compiled.raw;
  const texF = toLatex(exprStr);
  const aTex = formatExactValue(a).exactLatex ?? formatNumber(a, 4);
  const bTex = formatExactValue(b).exactLatex ?? formatNumber(b, 4);
  const formulaLatex = `\\int_{${aTex}}^{${bTex}} \\left(${texF}\\right)\\,dx`;

  if (compiled.error) {
    return {
      a,
      b,
      direction: b > a ? 1 : b < a ? -1 : 0,
      signedIntegral: NaN,
      positiveArea: NaN,
      negativeArea: NaN,
      geometricArea: NaN,
      signedExact: { exactLatex: null, exactText: null, decimal: '错误', isExact: false },
      geometricExact: { exactLatex: null, exactText: null, decimal: '错误', isExact: false },
      hasSingularity: true,
      singularityNote: compiled.error,
      zeroCrossings: [],
      errorEstimate: Infinity,
      formulaLatex,
    };
  }

  if (Math.abs(b - a) < 1e-13) {
    const zeroInfo = formatExactValue(0);
    return {
      a,
      b,
      direction: 0,
      signedIntegral: 0,
      positiveArea: 0,
      negativeArea: 0,
      geometricArea: 0,
      signedExact: zeroInfo,
      geometricExact: zeroInfo,
      hasSingularity: false,
      zeroCrossings: [],
      errorEstimate: 0,
      formulaLatex,
    };
  }

  const direction: 1 | -1 = b > a ? 1 : -1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);

  // 检查奇点
  const singularityNote = checkIntervalSingularity(compiled, lo, hi);
  if (singularityNote) {
    return {
      a,
      b,
      direction,
      signedIntegral: NaN,
      positiveArea: NaN,
      negativeArea: NaN,
      geometricArea: NaN,
      signedExact: { exactLatex: null, exactText: null, decimal: '发散/无定义', isExact: false },
      geometricExact: { exactLatex: null, exactText: null, decimal: '发散/无定义', isExact: false },
      hasSingularity: true,
      singularityNote,
      zeroCrossings: [],
      errorEstimate: Infinity,
      formulaLatex,
    };
  }

  // 收集子区间拆分点（零点 + 分段边界点），确保高精度拆分正负贡献与处理分段跳跃
  const splitSet: number[] = [lo];
  const zeros = findZeroCrossings(compiled.evaluate, lo, hi);
  for (const z of zeros) splitSet.push(z);
  if (compiled.isPiecewise) {
    for (const branch of compiled.branches) {
      for (const bp of branch.boundaryPoints) {
        if (bp > lo + 1e-9 && bp < hi - 1e-9) {
          splitSet.push(bp);
        }
      }
    }
  }
  splitSet.push(hi);
  splitSet.sort((u, v) => u - v);

  // 去重过近的拆分点
  const splits: number[] = [splitSet[0]];
  for (let i = 1; i < splitSet.length; i++) {
    if (splitSet[i] - splits[splits.length - 1] > 1e-8) {
      splits.push(splitSet[i]);
    }
  }

  let positiveArea = 0; // 正向区间 [lo, hi] 上方贡献（>= 0）
  let negativeArea = 0; // 正向区间 [lo, hi] 下方贡献（<= 0）
  let errorEstimate = 0;
  let allOk = true;

  for (let i = 0; i < splits.length - 1; i++) {
    const subL = splits[i];
    const subR = splits[i + 1];
    const res = adaptiveGaussKronrod(compiled.evaluate, subL, subR, 1e-11, 14);
    if (!res.ok) {
      allOk = false;
      continue;
    }
    errorEstimate += res.error;
    // 用子区间内中点判定符号
    const midVal = compiled.evaluate((subL + subR) * 0.5);
    if (res.value >= 0 && midVal >= -1e-9) {
      positiveArea += res.value;
    } else if (res.value <= 0 && midVal <= 1e-9) {
      negativeArea += res.value;
    } else {
      // 罕见情况下进一步用 |f| 分离
      const absRes = adaptiveGaussKronrod((x) => Math.abs(compiled.evaluate(x)), subL, subR, 1e-11, 14);
      if (absRes.ok) {
        positiveArea += (absRes.value + res.value) * 0.5;
        negativeArea += (res.value - absRes.value) * 0.5;
      } else if (res.value >= 0) {
        positiveArea += res.value;
      } else {
        negativeArea += res.value;
      }
    }
  }

  if (!allOk) {
    return {
      a,
      b,
      direction,
      signedIntegral: NaN,
      positiveArea: NaN,
      negativeArea: NaN,
      geometricArea: NaN,
      signedExact: { exactLatex: null, exactText: null, decimal: '数值不收敛', isExact: false },
      geometricExact: { exactLatex: null, exactText: null, decimal: '数值不收敛', isExact: false },
      hasSingularity: true,
      singularityNote: '该区间内函数变化过于剧烈或含奇点，自适应积分未收敛。',
      zeroCrossings: zeros,
      errorEstimate: Infinity,
      formulaLatex,
    };
  }

  // 带符号积分考虑上下限方向 (a > b 取负号)；实际几何面积始终为正
  const rawSigned = positiveArea + negativeArea;
  const signedIntegral = Math.abs(rawSigned) < 1e-11 ? 0 : direction * rawSigned;
  const geometricArea = positiveArea + Math.abs(negativeArea);

  const signedPositiveContribution = direction === 1 ? positiveArea : negativeArea;
  const signedNegativeContribution = direction === 1 ? negativeArea : positiveArea;

  return {
    a,
    b,
    direction,
    signedIntegral,
    positiveArea: signedPositiveContribution,
    negativeArea: signedNegativeContribution,
    geometricArea,
    signedExact: formatExactValue(signedIntegral, 1e-7),
    geometricExact: formatExactValue(geometricArea, 1e-7),
    hasSingularity: false,
    zeroCrossings: zeros,
    errorEstimate,
    formulaLatex,
  };
}
