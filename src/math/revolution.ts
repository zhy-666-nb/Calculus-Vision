import type {
  Point2D,
  RevolutionConfig,
  RevolutionMethodSummary,
  RevolutionResult,
  RevolutionSliceElement,
} from '../types/calculus';
import { adaptiveGaussKronrod } from './definiteIntegral';
import { compileExpression } from './expression';
import { formatExactValue, formatNumber, toLatex } from './symbolic';

/**
 * 求解给定高度 y 与封闭区域（由 upper(x), lower(x), x ∈ [a, b] 围成）相交的所有水平线段 [xL, xR]
 * 通过高密采样 + 根二分精化实现，适用于任意单值边界函数，无需人工求反函数！
 */
function findHorizontalCrossings(
  upperFn: (x: number) => number,
  lowerFn: (x: number) => number,
  a: number,
  b: number,
  y: number,
  samples = 240,
): [number, number][] {
  const inside = (x: number): boolean => {
    const u = upperFn(x);
    const l = lowerFn(x);
    if (!Number.isFinite(u) || !Number.isFinite(l)) return false;
    const hi = Math.max(u, l);
    const lo = Math.min(u, l);
    return y >= lo && y <= hi;
  };

  // 二分细化边界从 inside=true 到 inside=false 的精确 x
  const refineEdge = (xIn: number, xOut: number): number => {
    let l = xIn;
    let r = xOut;
    for (let i = 0; i < 36; i++) {
      const m = (l + r) * 0.5;
      if (inside(m)) l = m;
      else r = m;
    }
    return (l + r) * 0.5;
  };

  const intervals: [number, number][] = [];
  const dx = (b - a) / samples;
  let prevX = a;
  let prevIn = inside(a);
  let curStart: number | null = prevIn ? a : null;

  for (let i = 1; i <= samples; i++) {
    const x = i === samples ? b : a + i * dx;
    const curIn = inside(x);
    if (!prevIn && curIn) {
      curStart = refineEdge(x, prevX);
    } else if (prevIn && !curIn && curStart !== null) {
      const end = refineEdge(prevX, x);
      if (end > curStart + 1e-9) {
        intervals.push([curStart, end]);
      }
      curStart = null;
    }
    prevX = x;
    prevIn = curIn;
  }
  if (curStart !== null && b > curStart + 1e-9) {
    intervals.push([curStart, b]);
  }
  return intervals;
}

/**
 * 计算三维旋转体体积、精确符号值、双积分方法对比与微元几何数据
 */
export function computeRevolution(config: RevolutionConfig): RevolutionResult {
  const { upperExpr, lowerExpr, axis, method, slices: rawSlices } = config;
  const a = Math.min(config.a, config.b);
  const b = Math.max(config.a, config.b);
  const slicesCount = Math.max(1, Math.min(120, Math.round(rawSlices)));

  const upperCompiled = compileExpression(upperExpr);
  const lowerCompiled = compileExpression(lowerExpr.trim() ? lowerExpr : '0');

  const emptySummary = (m: 'disk' | 'washer' | 'shell', variable: 'x' | 'y'): RevolutionMethodSummary => ({
    method: m,
    volume: NaN,
    exact: { exactLatex: null, exactText: null, decimal: '错误', isExact: false },
    formulaLatex: '',
    variable,
    effectiveKind: m,
  });

  if (upperCompiled.error || lowerCompiled.error || b - a < 1e-8) {
    const errMsg = upperCompiled.error || lowerCompiled.error || '请确保积分区间满足 b > a';
    return {
      axis,
      a,
      b,
      yMin: 0,
      yMax: 1,
      activeMethod: emptySummary(method, axis === 'x' ? 'x' : 'x'),
      diskOrWasherSummary: emptySummary('disk', axis === 'x' ? 'x' : 'y'),
      shellSummary: emptySummary('shell', axis === 'x' ? 'y' : 'x'),
      methodDifference: NaN,
      methodsConsistent: false,
      slices: [],
      hasError: true,
      error: errMsg,
      upperSamples: [],
      lowerSamples: [],
      isDegenerateToDisk: true,
    };
  }

  const f = upperCompiled.evaluate;
  const g = lowerCompiled.evaluate;

  // 采样二维轮廓并确定区域 y 范围
  const profileCount = 120;
  const upperSamples: Point2D[] = [];
  const lowerSamples: Point2D[] = [];
  let yMin = Infinity;
  let yMax = -Infinity;
  let hasInnerHole = false;

  for (let i = 0; i <= profileCount; i++) {
    const x = a + ((b - a) * i) / profileCount;
    const y1 = f(x);
    const y2 = g(x);
    if (!Number.isFinite(y1) || !Number.isFinite(y2)) {
      return {
        axis,
        a,
        b,
        yMin: 0,
        yMax: 1,
        activeMethod: emptySummary(method, 'x'),
        diskOrWasherSummary: emptySummary('disk', 'x'),
        shellSummary: emptySummary('shell', 'x'),
        methodDifference: NaN,
        methodsConsistent: false,
        slices: [],
        hasError: true,
        error: `在区间 [${formatNumber(a, 2)}, ${formatNumber(b, 2)}] 的 x ≈ ${formatNumber(x, 3)} 处函数未定义`,
        upperSamples: [],
        lowerSamples: [],
        isDegenerateToDisk: true,
      };
    }
    upperSamples.push({ x, y: y1 });
    lowerSamples.push({ x, y: y2 });
    yMin = Math.min(yMin, y1, y2);
    yMax = Math.max(yMax, y1, y2);
    const rIn = axis === 'x' ? Math.min(Math.abs(y1), Math.abs(y2)) : 0;
    if (axis === 'x' && Math.abs(y1) > 1e-6 && Math.abs(y2) > 1e-6 && rIn > 1e-5) {
      hasInnerHole = true;
    }
  }

  const isDegenerateToDisk = axis === 'x' ? !hasInnerHole : a <= 0 && b >= 0 && Math.abs(a) < 1e-6;
  const aTex = formatExactValue(a).exactLatex ?? formatNumber(a, 3);
  const bTex = formatExactValue(b).exactLatex ?? formatNumber(b, 3);
  const yMinTex = formatExactValue(yMin).exactLatex ?? formatNumber(yMin, 3);
  const yMaxTex = formatExactValue(yMax).exactLatex ?? formatNumber(yMax, 3);
  const fTex = toLatex(upperExpr);
  const gExprClean = lowerExpr.trim() || '0';
  const gTex = toLatex(gExprClean);
  const gIsZero = gExprClean === '0';

  // ---------------- 绕 x 轴 ----------------
  let diskWasherVol = 0;
  let shellVol = 0;
  let diskOrWasherSummary: RevolutionMethodSummary;
  let shellSummary: RevolutionMethodSummary;

  if (axis === 'x') {
    // 1. 圆盘/圆环法（沿 x 积分）：V = π ∫_a^b (R(x)^2 - r(x)^2) dx
    const dwRes = adaptiveGaussKronrod(
      (x) => {
        const y1 = f(x);
        const y2 = g(x);
        if (y1 * y2 >= 0) {
          const R = Math.max(Math.abs(y1), Math.abs(y2));
          const r = Math.min(Math.abs(y1), Math.abs(y2));
          return Math.PI * (R * R - r * r);
        }
        // 如果曲线跨过旋转轴 x=0，物理上外包络取较大绝对值半径
        const R = Math.max(Math.abs(y1), Math.abs(y2));
        return Math.PI * R * R;
      },
      a,
      b,
      1e-10,
      13,
    );
    diskWasherVol = dwRes.ok ? dwRes.value : NaN;

    // 2. 柱壳法（沿 y 积分）：V = 2π ∫_{yMin}^{yMax} |y| * L(y) dy
    // 使用高精度梯形/Gauss 复合积分对水平截线总长积分（绕 x 轴时若区域跨越 y=0 则上下按 |y| 对称合并）
    const shRes = adaptiveGaussKronrod(
      (y) => {
        const segs = findHorizontalCrossings(f, g, a, b, y, 220);
        const len = segs.reduce((acc, [xl, xr]) => acc + (xr - xl), 0);
        return 2 * Math.PI * Math.abs(y) * len;
      },
      yMin,
      yMax,
      1e-9,
      13,
    );
    shellVol = shRes.ok ? shRes.value : NaN;

    const effectiveDW: 'disk' | 'washer' = hasInnerHole ? 'washer' : 'disk';
    const dwFormula =
      effectiveDW === 'disk'
        ? `V = \\pi \\int_{${aTex}}^{${bTex}} \\left(${fTex}\\right)^2\\,dx`
        : `V = \\pi \\int_{${aTex}}^{${bTex}} \\left[\\left(${fTex}\\right)^2 - \\left(${gTex}\\right)^2\\right]dx`;

    diskOrWasherSummary = {
      method: method === 'washer' ? 'washer' : 'disk',
      volume: diskWasherVol,
      exact: formatExactValue(diskWasherVol, 1e-6),
      formulaLatex: dwFormula,
      variable: 'x',
      effectiveKind: effectiveDW,
      note: effectiveDW === 'disk' && method === 'washer' ? '下边界为旋转轴，圆环法自动退化为圆盘法。' : undefined,
    };

    shellSummary = {
      method: 'shell',
      volume: shellVol,
      exact: formatExactValue(shellVol, 1e-5),
      formulaLatex: `V = 2\\pi \\int_{${yMinTex}}^{${yMaxTex}} |y|\\cdot L(y)\\,dy`,
      variable: 'y',
      effectiveKind: 'shell',
      note: '绕 x 轴使用柱壳法时，沿 y 轴累加水平微元条长度 L(y)。',
    };
  } else {
    // ---------------- 绕 y 轴 ----------------
    // 1. 柱壳法（沿 x 积分）：V = 2π ∫_a^b |x| * |f(x) - g(x)| dx
    const shRes = adaptiveGaussKronrod(
      (x) => 2 * Math.PI * Math.abs(x) * Math.abs(f(x) - g(x)),
      a,
      b,
      1e-10,
      13,
    );
    shellVol = shRes.ok ? shRes.value : NaN;

    // 2. 圆盘/圆环法（沿 y 积分）：对每个 y 求水平截线 [xL, xR]，计算 π ∑ (x_out² - x_in²)
    const dwRes = adaptiveGaussKronrod(
      (y) => {
        const segs = findHorizontalCrossings(f, g, a, b, y, 240);
        let area = 0;
        for (const [xl, xr] of segs) {
          if (xl * xr >= 0) {
            const R = Math.max(Math.abs(xl), Math.abs(xr));
            const r = Math.min(Math.abs(xl), Math.abs(xr));
            area += Math.PI * (R * R - r * r);
          } else {
            const R = Math.max(Math.abs(xl), Math.abs(xr));
            area += Math.PI * R * R;
          }
        }
        return area;
      },
      yMin,
      yMax,
      1e-9,
      13,
    );
    diskWasherVol = dwRes.ok ? dwRes.value : NaN;

    const dwFormula = `V = \\pi \\int_{${yMinTex}}^{${yMaxTex}} \\left[R(y)^2 - r(y)^2\\right]dy`;
    const shFormula = gIsZero
      ? `V = 2\\pi \\int_{${aTex}}^{${bTex}} |x|\\cdot\\left|${fTex}\\right|\\,dx`
      : `V = 2\\pi \\int_{${aTex}}^{${bTex}} |x|\\cdot\\left|\\left(${fTex}\\right) - \\left(${gTex}\\right)\\right|\\,dx`;

    diskOrWasherSummary = {
      method: method === 'disk' ? 'disk' : 'washer',
      volume: diskWasherVol,
      exact: formatExactValue(diskWasherVol, 1e-5),
      formulaLatex: dwFormula,
      variable: 'y',
      effectiveKind: 'washer',
      note: '绕 y 轴使用圆盘/圆环法时，沿 y 轴对水平截线内外半径积分。',
    };

    shellSummary = {
      method: 'shell',
      volume: shellVol,
      exact: formatExactValue(shellVol, 1e-6),
      formulaLatex: shFormula,
      variable: 'x',
      effectiveKind: 'shell',
      note: '绕 y 轴优先使用柱壳法，微元半径为 |x|、高度为 |f(x)-g(x)|。',
    };
  }

  // 生成用于 Three.js 渲染的切片微元数组
  const slices: RevolutionSliceElement[] = [];
  if (axis === 'x' && (method === 'disk' || method === 'washer')) {
    const dx = (b - a) / slicesCount;
    for (let i = 0; i < slicesCount; i++) {
      const xm = a + (i + 0.5) * dx;
      const y1 = f(xm);
      const y2 = g(xm);
      const R = Math.max(Math.abs(y1), Math.abs(y2));
      const r = y1 * y2 >= 0 ? Math.min(Math.abs(y1), Math.abs(y2)) : 0;
      slices.push({
        position: xm,
        thickness: dx,
        outerRadius: R,
        innerRadius: r,
        height: dx,
        intervalStart: xm - dx * 0.5,
        intervalEnd: xm + dx * 0.5,
        volumeContribution: Math.PI * (R * R - r * r) * dx,
      });
    }
  } else if (axis === 'y' && method === 'shell') {
    const dx = (b - a) / slicesCount;
    for (let i = 0; i < slicesCount; i++) {
      const xm = a + (i + 0.5) * dx;
      const y1 = f(xm);
      const y2 = g(xm);
      const lo = Math.min(y1, y2);
      const hi = Math.max(y1, y2);
      const h = hi - lo;
      const radius = Math.abs(xm);
      slices.push({
        position: xm,
        thickness: dx,
        outerRadius: radius + dx * 0.5,
        innerRadius: Math.max(0, radius - dx * 0.5),
        height: h,
        intervalStart: lo,
        intervalEnd: hi,
        volumeContribution: 2 * Math.PI * radius * h * dx,
      });
    }
  } else if (axis === 'x' && method === 'shell') {
    const dy = Math.max(1e-6, (yMax - yMin) / slicesCount);
    for (let i = 0; i < slicesCount; i++) {
      const ym = yMin + (i + 0.5) * dy;
      const segs = findHorizontalCrossings(f, g, a, b, ym, 100);
      for (const [xl, xr] of segs) {
        const len = xr - xl;
        const radius = Math.abs(ym);
        slices.push({
          position: ym,
          thickness: dy,
          outerRadius: radius + dy * 0.5,
          innerRadius: Math.max(0, radius - dy * 0.5),
          height: len,
          intervalStart: xl,
          intervalEnd: xr,
          volumeContribution: 2 * Math.PI * radius * len * dy,
        });
      }
    }
  } else {
    // 绕 y 轴，圆盘/圆环法（水平切片沿 y）
    const dy = Math.max(1e-6, (yMax - yMin) / slicesCount);
    for (let i = 0; i < slicesCount; i++) {
      const ym = yMin + (i + 0.5) * dy;
      const segs = findHorizontalCrossings(f, g, a, b, ym, 100);
      for (const [xl, xr] of segs) {
        const R = Math.max(Math.abs(xl), Math.abs(xr));
        const r = xl * xr >= 0 ? Math.min(Math.abs(xl), Math.abs(xr)) : 0;
        slices.push({
          position: ym,
          thickness: dy,
          outerRadius: R,
          innerRadius: r,
          height: dy,
          intervalStart: ym - dy * 0.5,
          intervalEnd: ym + dy * 0.5,
          volumeContribution: Math.PI * (R * R - r * r) * dy,
        });
      }
    }
  }

  const activeMethod = method === 'shell' ? shellSummary : diskOrWasherSummary;
  const methodDifference =
    Number.isFinite(diskWasherVol) && Number.isFinite(shellVol) ? Math.abs(diskWasherVol - shellVol) : NaN;
  const methodsConsistent = Number.isFinite(methodDifference) && methodDifference < Math.max(1e-4, Math.abs(shellVol) * 1e-4);

  return {
    axis,
    a,
    b,
    yMin,
    yMax,
    activeMethod,
    diskOrWasherSummary,
    shellSummary,
    methodDifference,
    methodsConsistent,
    slices,
    upperSamples,
    lowerSamples,
    isDegenerateToDisk,
  };
}
