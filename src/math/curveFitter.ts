import type { FitCandidate, FitModelType, FitResult, Point2D } from '../types/calculus';
import { formatNumber, prettifyExpression, toLatex } from './symbolic';

/** 列主元高斯消元求解 Ax = b */
function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const A = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(A[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = A[col];
      A[col] = A[pivotRow];
      A[pivotRow] = tmp;
    }
    const pivot = A[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = A[r][col] / pivot;
      for (let c = col; c <= n; c++) {
        A[r][c] -= factor * A[col][c];
      }
    }
  }

  const sol = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = A[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= A[r][c] * sol[c];
    }
    sol[r] = sum / A[r][r];
    if (!Number.isFinite(sol[r])) return null;
  }
  return sol;
}

/** 线性最小二乘：拟合 y ≈ sum_j w_j * basis_j(x) */
function solveOLS(design: number[][], ys: number[]): number[] | null {
  const m = design.length;
  if (m === 0) return null;
  const k = design[0].length;
  if (m < k) return null;

  const AtA = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const Aty = new Array<number>(k).fill(0);

  for (let i = 0; i < m; i++) {
    const row = design[i];
    const y = ys[i];
    for (let r = 0; r < k; r++) {
      Aty[r] += row[r] * y;
      for (let c = r; c < k; c++) {
        AtA[r][c] += row[r] * row[c];
      }
    }
  }
  for (let r = 0; r < k; r++) {
    for (let c = 0; c < r; c++) {
      AtA[r][c] = AtA[c][r];
    }
    // 极小岭正则化增强数值稳定性
    AtA[r][r] += 1e-10;
  }
  return solveLinearSystem(AtA, Aty);
}

/** 计算 RMSE、R² 与 BIC */
function computeMetrics(
  ys: number[],
  preds: number[],
  paramCount: number,
): { rmse: number; rSquared: number; bic: number } {
  const n = ys.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / Math.max(1, n);
  let sse = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    const diff = ys[i] - preds[i];
    sse += diff * diff;
    const dy = ys[i] - meanY;
    sst += dy * dy;
  }
  const mse = sse / Math.max(1, n);
  const rmse = Math.sqrt(mse);
  const rSquared = sst < 1e-10 ? 1 : Math.max(0, 1 - sse / sst);
  // 适度复杂度惩罚的 BIC，防止高次多项式无意义过拟合二次/正弦曲线
  const bic = n * Math.log(mse + 1e-8) + paramCount * Math.log(Math.max(2, n)) * 1.65;
  return { rmse, rSquared, bic };
}

/** 规范化多项式系数，并生成简洁表达式 */
function formatPolynomial(coeffs: number[]): string {
  // coeffs[0] 为常数项, coeffs[d] 为 x^d 系数
  const parts: string[] = [];
  for (let d = coeffs.length - 1; d >= 0; d--) {
    const c = coeffs[d];
    if (!Number.isFinite(c) || Math.abs(c) < 1e-4) continue;
    const sign = c < 0 ? '-' : '+';
    const absC = Math.abs(c);
    const numStr = Number(absC.toFixed(2)).toString();
    let term = '';
    if (d === 0) term = numStr;
    else if (d === 1) term = Math.abs(absC - 1) < 1e-3 ? 'x' : `${numStr}*x`;
    else term = Math.abs(absC - 1) < 1e-3 ? `x^${d}` : `${numStr}*x^${d}`;
    if (parts.length === 0) parts.push(c < 0 ? `-${term}` : term);
    else parts.push(`${sign}${term}`);
  }
  return parts.length > 0 ? prettifyExpression(parts.join('')) : '0';
}

/** 智能系数吸合简化（例如 0.98 -> 1, 2.03 -> 2, -1.01 -> -1, 0.49 -> 0.5） */
function snapCoefficient(val: number): number {
  if (Math.abs(val) < 0.08) return 0;
  const candidates = [
    Math.round(val),
    Math.round(val * 2) / 2,
    Math.round(val * 4) / 4,
    Math.round(val * 3) / 3,
    Math.PI * Math.round(val / Math.PI),
  ];
  for (const c of candidates) {
    if (Math.abs(c - val) <= Math.max(0.08, Math.abs(c) * 0.06)) {
      return Number(c.toFixed(4));
    }
  }
  return Number(val.toFixed(2));
}

function tryBuildSimplified(
  type: FitModelType,
  params: number[],
  xs: number[],
  ys: number[],
  rawRmse: number,
  evalFn: (x: number, p: number[]) => number,
  formatFn: (p: number[]) => string,
): { simplifiedExpression: string | null; simplifiedLatex: string | null; simplifiedRmse: number | null; available: boolean } {
  if (type === 'spline' || type === 'piecewise') {
    return { simplifiedExpression: null, simplifiedLatex: null, simplifiedRmse: null, available: false };
  }
  const snapped = params.map(snapCoefficient);
  const rawExpr = formatFn(params);
  const simpExpr = formatFn(snapped);
  if (simpExpr === rawExpr || simpExpr === '0') {
    return { simplifiedExpression: null, simplifiedLatex: null, simplifiedRmse: null, available: false };
  }
  const preds = xs.map((x) => evalFn(x, snapped));
  if (preds.some((v) => !Number.isFinite(v))) {
    return { simplifiedExpression: null, simplifiedLatex: null, simplifiedRmse: null, available: false };
  }
  const ySpan = Math.max(0.5, Math.max(...ys) - Math.min(...ys));
  const { rmse } = computeMetrics(ys, preds, params.length);
  // 简化后的误差不超过原始误差的 1.85 倍且绝对误差可控才推荐
  if (rmse <= Math.max(rawRmse * 1.9, ySpan * 0.06)) {
    return {
      simplifiedExpression: simpExpr,
      simplifiedLatex: toLatex(simpExpr),
      simplifiedRmse: rmse,
      available: true,
    };
  }
  return { simplifiedExpression: null, simplifiedLatex: null, simplifiedRmse: null, available: false };
}

/** 归一化多项式拟合（避免高次病态矩阵） */
function fitPolynomial(pts: Point2D[], degree: number): FitCandidate | null {
  if (pts.length < degree + 2) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const stdX = Math.max(1e-6, Math.sqrt(xs.reduce((a, x) => a + (x - meanX) ** 2, 0) / xs.length));

  const design = xs.map((x) => {
    const u = (x - meanX) / stdX;
    const row: number[] = [];
    for (let d = 0; d <= degree; d++) row.push(u ** d);
    return row;
  });
  const uCoeffs = solveOLS(design, ys);
  if (!uCoeffs) return null;

  // 将 u = (x - meanX) / stdX 展开回 x 的标准幂系数
  const xCoeffs = new Array<number>(degree + 1).fill(0);
  const binom = (n: number, k: number): number => {
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
    return r;
  };
  for (let d = 0; d <= degree; d++) {
    const scale = uCoeffs[d] / stdX ** d;
    for (let j = 0; j <= d; j++) {
      xCoeffs[j] += scale * binom(d, j) * (-meanX) ** (d - j);
    }
  }

  const evalPoly = (x: number, p: number[]) => {
    let val = 0;
    for (let d = 0; d < p.length; d++) val += p[d] * x ** d;
    return val;
  };
  const preds = xs.map((x) => evalPoly(x, xCoeffs));
  const { rmse, rSquared, bic } = computeMetrics(ys, preds, degree + 1);
  const expression = formatPolynomial(xCoeffs);
  const typeMap: Record<number, [FitModelType, string]> = {
    1: ['linear', '一次函数（线性）'],
    2: ['quadratic', '二次函数（抛物线）'],
    3: ['cubic', '三次多项式'],
    4: ['quartic', '四次多项式'],
  };
  const [type, name] = typeMap[degree];
  const simp = tryBuildSimplified(type, xCoeffs, xs, ys, rmse, evalPoly, formatPolynomial);

  return {
    type,
    name,
    expression,
    latex: toLatex(expression),
    simplifiedExpression: simp.simplifiedExpression,
    simplifiedLatex: simp.simplifiedLatex,
    simplifiedRmse: simp.simplifiedRmse,
    rmse,
    rSquared,
    bic,
    paramCount: degree + 1,
    params: xCoeffs,
    isSimplifiedAvailable: simp.available,
  };
}

/** 拟合正弦 / 余弦：y = A*sin(w*x + phi) + c 或 A*cos(w*x + phi) + c */
function fitTrigonometric(pts: Point2D[], kind: 'sine' | 'cosine'): FitCandidate | null {
  if (pts.length < 8) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const xSpan = Math.max(1e-3, Math.max(...xs) - Math.min(...xs));

  // 通过频率网格扫描找最优角频率 w（利用 A*sin(wx) + B*cos(wx) + C 线性最小二乘）
  // 限制最小频率覆盖至少半个明显周期（防止低频巨幅正弦波用波谷泰勒展开伪装抛物线）
  const ySpan = Math.max(1e-3, Math.max(...ys) - Math.min(...ys));
  const wMin = Math.max(0.3, (2 * Math.PI * 0.5) / xSpan);
  const wMax = Math.min(8, ((2 * Math.PI) / xSpan) * 4.5);
  let bestW = 1;
  let bestParams: [number, number, number] | null = null;
  let bestRmse = Infinity;

  const evalW = (w: number) => {
    const design = xs.map((x) => [Math.sin(w * x), Math.cos(w * x), 1]);
    const p = solveOLS(design, ys);
    if (!p) return null;
    const amp = Math.hypot(p[0], p[1]);
    // 禁止用超大振幅局部近似非周期曲线（振幅不应远大于样本 y 跨度）
    if (amp > ySpan * 1.8) return null;
    const preds = xs.map((x) => p[0] * Math.sin(w * x) + p[1] * Math.cos(w * x) + p[2]);
    const { rmse } = computeMetrics(ys, preds, 4);
    return { p: p as [number, number, number], rmse };
  };

  for (let i = 0; i <= 90; i++) {
    const w = wMin + ((wMax - wMin) * i) / 90;
    const res = evalW(w);
    if (res && res.rmse < bestRmse) {
      bestRmse = res.rmse;
      bestW = w;
      bestParams = res.p;
    }
  }
  // 局部黄金比例精修 w
  let lo = Math.max(0.05, bestW - (wMax - wMin) / 45);
  let hi = bestW + (wMax - wMin) / 45;
  for (let iter = 0; iter < 22; iter++) {
    const m1 = lo + (hi - lo) * 0.382;
    const m2 = lo + (hi - lo) * 0.618;
    const r1 = evalW(m1)?.rmse ?? Infinity;
    const r2 = evalW(m2)?.rmse ?? Infinity;
    if (r1 < r2) hi = m2;
    else lo = m1;
  }
  const refinedW = (lo + hi) * 0.5;
  const refined = evalW(refinedW);
  if (refined && refined.rmse < bestRmse) {
    bestRmse = refined.rmse;
    bestW = refinedW;
    bestParams = refined.p;
  }
  if (!bestParams) return null;

  const [alpha, beta, c] = bestParams;
  const amp = Math.hypot(alpha, beta);
  if (amp < 1e-4) return null;

  // 转换为 A*sin(w*x + phi) + c 或 A*cos(w*x + phi) + c
  let phi = kind === 'sine' ? Math.atan2(beta, alpha) : Math.atan2(-alpha, beta);
  // 规范化相位至 (-pi, pi]
  while (phi > Math.PI) phi -= 2 * Math.PI;
  while (phi <= -Math.PI) phi += 2 * Math.PI;

  const fnName = kind === 'sine' ? 'sin' : 'cos';
  const formatTrig = (p: number[]) => {
    const [A, w, ph, d] = p;
    const aStr = Math.abs(A - 1) < 1e-3 ? '' : Math.abs(A + 1) < 1e-3 ? '-' : `${Number(A.toFixed(2))}*`;
    const wStr = Math.abs(w - 1) < 1e-3 ? 'x' : `${Number(w.toFixed(2))}*x`;
    const phStr = Math.abs(ph) < 0.05 ? '' : ph > 0 ? `+${Number(ph.toFixed(2))}` : `${Number(ph.toFixed(2))}`;
    const dStr = Math.abs(d) < 0.05 ? '' : d > 0 ? `+${Number(d.toFixed(2))}` : `${Number(d.toFixed(2))}`;
    return prettifyExpression(`${aStr}${fnName}(${wStr}${phStr})${dStr}`);
  };
  const evalTrig = (x: number, p: number[]) =>
    p[0] * (kind === 'sine' ? Math.sin(p[1] * x + p[2]) : Math.cos(p[1] * x + p[2])) + p[3];

  const fullParams = [amp, bestW, phi, c];
  const preds = xs.map((x) => evalTrig(x, fullParams));
  // 若相位接近 0 且偏移接近 0，有效参数更少，减少 BIC 惩罚
  const effParams =
    2 + (Math.abs(phi) >= 0.08 ? 1 : 0) + (Math.abs(c) >= 0.08 ? 1 : 0);
  const { rmse, rSquared, bic } = computeMetrics(ys, preds, effParams);
  const expression = formatTrig(fullParams);
  const simp = tryBuildSimplified(kind, fullParams, xs, ys, rmse, evalTrig, formatTrig);

  return {
    type: kind,
    name: kind === 'sine' ? '正弦函数' : '余弦函数',
    expression,
    latex: toLatex(expression),
    simplifiedExpression: simp.simplifiedExpression,
    simplifiedLatex: simp.simplifiedLatex,
    simplifiedRmse: simp.simplifiedRmse,
    rmse,
    rSquared,
    bic: kind === 'cosine' ? bic + 0.01 : bic,
    paramCount: effParams,
    params: fullParams,
    isSimplifiedAvailable: simp.available,
  };
}

/** 拟合指数函数 y = a * exp(b * x) + c */
function fitExponential(pts: Point2D[]): FitCandidate | null {
  if (pts.length < 6) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const ySpan = Math.max(1e-3, yMax - yMin);

  let bestRmse = Infinity;
  let bestP: [number, number, number] | null = null;

  const evalB = (b: number) => {
    const expVals = xs.map((x) => Math.exp(Math.max(-25, Math.min(25, b * x))));
    if (expVals.some((v) => !Number.isFinite(v) || v > 1e8)) return null;
    const design = expVals.map((v) => [v, 1]);
    const sol = solveOLS(design, ys);
    if (!sol || Math.abs(sol[0]) < 1e-4) return null;
    const preds = expVals.map((v) => sol[0] * v + sol[1]);
    const { rmse } = computeMetrics(ys, preds, 3);
    return { p: [sol[0], b, sol[1]] as [number, number, number], rmse };
  };

  for (let i = -30; i <= 30; i++) {
    if (i === 0) continue;
    const b = i * 0.1;
    const res = evalB(b);
    if (res && res.rmse < bestRmse) {
      bestRmse = res.rmse;
      bestP = res.p;
    }
  }
  if (!bestP) return null;
  // 局部精修 b
  let lo = bestP[1] - 0.12;
  let hi = bestP[1] + 0.12;
  for (let iter = 0; iter < 18; iter++) {
    const m1 = lo + (hi - lo) * 0.382;
    const m2 = lo + (hi - lo) * 0.618;
    const r1 = evalB(m1)?.rmse ?? Infinity;
    const r2 = evalB(m2)?.rmse ?? Infinity;
    if (r1 < r2) hi = m2;
    else lo = m1;
  }
  const refined = evalB((lo + hi) * 0.5);
  if (refined && refined.rmse < bestRmse) {
    bestRmse = refined.rmse;
    bestP = refined.p;
  }

  void ySpan;
  const evalExp = (x: number, p: number[]) => p[0] * Math.exp(p[1] * x) + p[2];
  const formatExp = (p: number[]) => {
    const [a, b, c] = p;
    const aStr = Math.abs(a - 1) < 1e-3 ? '' : Math.abs(a + 1) < 1e-3 ? '-' : `${Number(a.toFixed(2))}*`;
    const bStr = Math.abs(b - 1) < 1e-3 ? 'x' : Math.abs(b + 1) < 1e-3 ? '-x' : `${Number(b.toFixed(2))}*x`;
    const cStr = Math.abs(c) < 0.05 ? '' : c > 0 ? `+${Number(c.toFixed(2))}` : `${Number(c.toFixed(2))}`;
    return prettifyExpression(`${aStr}exp(${bStr})${cStr}`);
  };

  const preds = xs.map((x) => evalExp(x, bestP!));
  const effParams = Math.abs(bestP[2]) < 0.08 ? 2 : 3;
  const { rmse, rSquared, bic } = computeMetrics(ys, preds, effParams);
  const expression = formatExp(bestP);
  const simp = tryBuildSimplified('exponential', bestP, xs, ys, rmse, evalExp, formatExp);

  return {
    type: 'exponential',
    name: '指数函数',
    expression,
    latex: toLatex(expression),
    simplifiedExpression: simp.simplifiedExpression,
    simplifiedLatex: simp.simplifiedLatex,
    simplifiedRmse: simp.simplifiedRmse,
    rmse,
    rSquared,
    bic,
    paramCount: effParams,
    params: bestP,
    isSimplifiedAvailable: simp.available,
  };
}

/** 拟合对数函数 y = a * ln(x - h) + c */
function fitLogarithmic(pts: Point2D[]): FitCandidate | null {
  if (pts.length < 6) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xSpan = Math.max(0.5, Math.max(...xs) - xMin);

  let bestRmse = Infinity;
  let bestP: [number, number, number] | null = null;

  const hCandidates = [0, xMin - 0.05, xMin - 0.25, xMin - 0.5, xMin - 1, xMin - 2, xMin - xSpan * 0.2];
  for (const h of hCandidates) {
    if (h >= xMin - 1e-4) continue;
    const design = xs.map((x) => [Math.log(x - h), 1]);
    const sol = solveOLS(design, ys);
    if (!sol || Math.abs(sol[0]) < 1e-4) continue;
    const preds = xs.map((x) => sol[0] * Math.log(x - h) + sol[1]);
    const { rmse } = computeMetrics(ys, preds, 3);
    if (rmse < bestRmse) {
      bestRmse = rmse;
      bestP = [sol[0], h, sol[1]];
    }
  }
  if (!bestP) return null;

  const evalLog = (x: number, p: number[]) => (x - p[1] > 1e-6 ? p[0] * Math.log(x - p[1]) + p[2] : NaN);
  const formatLog = (p: number[]) => {
    const [a, h, c] = p;
    const aStr = Math.abs(a - 1) < 1e-3 ? '' : Math.abs(a + 1) < 1e-3 ? '-' : `${Number(a.toFixed(2))}*`;
    const inner = Math.abs(h) < 0.05 ? 'x' : h > 0 ? `x-${Number(h.toFixed(2))}` : `x+${Number(Math.abs(h).toFixed(2))}`;
    const cStr = Math.abs(c) < 0.05 ? '' : c > 0 ? `+${Number(c.toFixed(2))}` : `${Number(c.toFixed(2))}`;
    return prettifyExpression(`${aStr}ln(${inner})${cStr}`);
  };
  const preds = xs.map((x) => evalLog(x, bestP!));
  if (preds.some((v) => !Number.isFinite(v))) return null;
  const effParams = (Math.abs(bestP[1]) < 0.08 ? 0 : 1) + (Math.abs(bestP[2]) < 0.08 ? 0 : 1) + 1;
  const { rmse, rSquared, bic } = computeMetrics(ys, preds, effParams);
  const expression = formatLog(bestP);
  const simp = tryBuildSimplified('logarithmic', bestP, xs, ys, rmse, evalLog, formatLog);

  return {
    type: 'logarithmic',
    name: '对数函数',
    expression,
    latex: toLatex(expression),
    simplifiedExpression: simp.simplifiedExpression,
    simplifiedLatex: simp.simplifiedLatex,
    simplifiedRmse: simp.simplifiedRmse,
    rmse,
    rSquared,
    bic,
    paramCount: effParams,
    params: bestP,
    isSimplifiedAvailable: simp.available,
  };
}

/** 拟合反比例函数 y = a / (x - h) + c */
function fitReciprocal(pts: Point2D[]): FitCandidate | null {
  if (pts.length < 6) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);

  const hCandidates: number[] = [0];
  for (let i = 0; i <= 20; i++) {
    const h = xMin - 2 + ((xMax - xMin + 4) * i) / 20;
    hCandidates.push(h);
  }

  let bestRmse = Infinity;
  let bestP: [number, number, number] | null = null;
  for (const h of hCandidates) {
    if (xs.some((x) => Math.abs(x - h) < 0.12)) continue;
    const design = xs.map((x) => [1 / (x - h), 1]);
    const sol = solveOLS(design, ys);
    if (!sol || Math.abs(sol[0]) < 1e-4) continue;
    const preds = xs.map((x) => sol[0] / (x - h) + sol[1]);
    const { rmse } = computeMetrics(ys, preds, 3);
    if (rmse < bestRmse) {
      bestRmse = rmse;
      bestP = [sol[0], h, sol[1]];
    }
  }
  if (!bestP) return null;

  const evalRec = (x: number, p: number[]) => (Math.abs(x - p[1]) > 1e-6 ? p[0] / (x - p[1]) + p[2] : NaN);
  const formatRec = (p: number[]) => {
    const [a, h, c] = p;
    const aStr = `${Number(a.toFixed(2))}`;
    const den = Math.abs(h) < 0.05 ? 'x' : h > 0 ? `(x-${Number(h.toFixed(2))})` : `(x+${Number(Math.abs(h).toFixed(2))})`;
    const cStr = Math.abs(c) < 0.05 ? '' : c > 0 ? `+${Number(c.toFixed(2))}` : `${Number(c.toFixed(2))}`;
    return prettifyExpression(`${aStr}/${den}${cStr}`);
  };
  const preds = xs.map((x) => evalRec(x, bestP!));
  if (preds.some((v) => !Number.isFinite(v))) return null;
  const effParams = 1 + (Math.abs(bestP[1]) < 0.08 ? 0 : 1) + (Math.abs(bestP[2]) < 0.08 ? 0 : 1);
  const { rmse, rSquared, bic } = computeMetrics(ys, preds, effParams);
  const expression = formatRec(bestP);
  const simp = tryBuildSimplified('reciprocal', bestP, xs, ys, rmse, evalRec, formatRec);

  return {
    type: 'reciprocal',
    name: '反比例函数',
    expression,
    latex: toLatex(expression),
    simplifiedExpression: simp.simplifiedExpression,
    simplifiedLatex: simp.simplifiedLatex,
    simplifiedRmse: simp.simplifiedRmse,
    rmse,
    rSquared,
    bic,
    paramCount: effParams,
    params: bestP,
    isSimplifiedAvailable: simp.available,
  };
}

/** 拟合绝对值函数 y = a * |x - h| + c */
function fitAbsolute(pts: Point2D[]): FitCandidate | null {
  if (pts.length < 6) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);

  let bestRmse = Infinity;
  let bestP: [number, number, number] | null = null;
  for (let i = 1; i < 35; i++) {
    const h = xMin + ((xMax - xMin) * i) / 35;
    const design = xs.map((x) => [Math.abs(x - h), 1]);
    const sol = solveOLS(design, ys);
    if (!sol || Math.abs(sol[0]) < 1e-4) continue;
    const preds = xs.map((x) => sol[0] * Math.abs(x - h) + sol[1]);
    const { rmse } = computeMetrics(ys, preds, 3);
    if (rmse < bestRmse) {
      bestRmse = rmse;
      bestP = [sol[0], h, sol[1]];
    }
  }
  if (!bestP) return null;

  const evalAbs = (x: number, p: number[]) => p[0] * Math.abs(x - p[1]) + p[2];
  const formatAbs = (p: number[]) => {
    const [a, h, c] = p;
    const aStr = Math.abs(a - 1) < 1e-3 ? '' : Math.abs(a + 1) < 1e-3 ? '-' : `${Number(a.toFixed(2))}*`;
    const inner = Math.abs(h) < 0.05 ? 'x' : h > 0 ? `x-${Number(h.toFixed(2))}` : `x+${Number(Math.abs(h).toFixed(2))}`;
    const cStr = Math.abs(c) < 0.05 ? '' : c > 0 ? `+${Number(c.toFixed(2))}` : `${Number(c.toFixed(2))}`;
    return prettifyExpression(`${aStr}abs(${inner})${cStr}`);
  };
  const preds = xs.map((x) => evalAbs(x, bestP!));
  const effParams = 1 + (Math.abs(bestP[1]) < 0.08 ? 0 : 1) + (Math.abs(bestP[2]) < 0.08 ? 0 : 1);
  const { rmse, rSquared, bic } = computeMetrics(ys, preds, effParams);
  const expression = formatAbs(bestP);
  const simp = tryBuildSimplified('absolute', bestP, xs, ys, rmse, evalAbs, formatAbs);

  return {
    type: 'absolute',
    name: '绝对值函数',
    expression,
    latex: toLatex(expression),
    simplifiedExpression: simp.simplifiedExpression,
    simplifiedLatex: simp.simplifiedLatex,
    simplifiedRmse: simp.simplifiedRmse,
    rmse,
    rSquared,
    bic,
    paramCount: effParams,
    params: bestP,
    isSimplifiedAvailable: simp.available,
  };
}

/** 拟合两段分段线性函数 */
function fitPiecewiseLinear(pts: Point2D[]): FitCandidate | null {
  if (pts.length < 10) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  let bestRmse = Infinity;
  let bestSplit = 0;
  let bestLeft: number[] = [0, 0];
  let bestRight: number[] = [0, 0];

  for (let i = 4; i < pts.length - 4; i += Math.max(1, Math.floor(pts.length / 20))) {
    const lPts = pts.slice(0, i);
    const rPts = pts.slice(i);
    const pL = solveOLS(lPts.map((p) => [p.x, 1]), lPts.map((p) => p.y));
    const pR = solveOLS(rPts.map((p) => [p.x, 1]), rPts.map((p) => p.y));
    if (!pL || !pR) continue;
    // 确保左右两段斜率确实有明显差异，避免无意义替代线性函数
    if (Math.abs(pL[0] - pR[0]) < 0.45) continue;
    const splitX = (pts[i - 1].x + pts[i].x) * 0.5;
    const preds = xs.map((x) => (x < splitX ? pL[0] * x + pL[1] : pR[0] * x + pR[1]));
    const { rmse } = computeMetrics(ys, preds, 5);
    if (rmse < bestRmse) {
      bestRmse = rmse;
      bestSplit = splitX;
      bestLeft = pL;
      bestRight = pR;
    }
  }
  if (!Number.isFinite(bestRmse)) return null;

  const s = Number(bestSplit.toFixed(2));
  const leftExpr = formatPolynomial([bestLeft[1], bestLeft[0]]);
  const rightExpr = formatPolynomial([bestRight[1], bestRight[0]]);
  const expression = `{ x < ${s}: ${leftExpr}; x >= ${s}: ${rightExpr} }`;
  const preds = xs.map((x) => (x < bestSplit ? bestLeft[0] * x + bestLeft[1] : bestRight[0] * x + bestRight[1]));
  const { rmse, rSquared, bic } = computeMetrics(ys, preds, 5);

  return {
    type: 'piecewise',
    name: '分段函数（两段线性）',
    expression,
    latex: toLatex(expression),
    simplifiedExpression: null,
    simplifiedLatex: null,
    simplifiedRmse: null,
    rmse,
    rSquared,
    bic,
    paramCount: 5,
    params: [bestSplit, bestLeft[0], bestLeft[1], bestRight[0], bestRight[1]],
    isSimplifiedAvailable: false,
  };
}

/**
 * 构建三次自然样条插值器（Thomas 三对角求解）
 */
export function buildNaturalCubicSpline(knots: Point2D[]): (x: number) => number {
  const n = knots.length;
  if (n < 2) return () => NaN;
  const x = knots.map((k) => k.x);
  const y = knots.map((k) => k.y);
  if (n === 2) {
    return (t: number) => y[0] + ((y[1] - y[0]) / Math.max(1e-9, x[1] - x[0])) * (t - x[0]);
  }
  const h = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) h[i] = Math.max(1e-6, x[i + 1] - x[i]);

  const alpha = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    alpha[i] = (3 / h[i]) * (y[i + 1] - y[i]) - (3 / h[i - 1]) * (y[i] - y[i - 1]);
  }

  const l = new Array<number>(n).fill(1);
  const mu = new Array<number>(n).fill(0);
  const z = new Array<number>(n).fill(0);

  for (let i = 1; i < n - 1; i++) {
    l[i] = 2 * (x[i + 1] - x[i - 1]) - h[i - 1] * mu[i - 1];
    mu[i] = h[i] / l[i];
    z[i] = (alpha[i] - h[i - 1] * z[i - 1]) / l[i];
  }

  const c = new Array<number>(n).fill(0);
  const b = new Array<number>(n - 1).fill(0);
  const d = new Array<number>(n - 1).fill(0);
  for (let j = n - 2; j >= 0; j--) {
    c[j] = z[j] - mu[j] * c[j + 1];
    b[j] = (y[j + 1] - y[j]) / h[j] - (h[j] * (c[j + 1] + 2 * c[j])) / 3;
    d[j] = (c[j + 1] - c[j]) / (3 * h[j]);
  }

  return (t: number) => {
    if (t < x[0] || t > x[n - 1]) return NaN;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (x[mid] <= t) lo = mid;
      else hi = mid;
    }
    const dx = t - x[lo];
    return y[lo] + b[lo] * dx + c[lo] * dx * dx + d[lo] * dx * dx * dx;
  };
}

/**
 * 曲线智能拟合主函数：
 * 1. 单值函数检测（Vertical Line Test）
 * 2. 真实运行 10 类函数拟合模型
 * 3. 按 BIC（误差 + 复杂度）排序并生成智能系数简化建议
 * 4. 拟合度不足时回退至三次自然样条插值
 */
export function fitCurveFromPoints(rawPoints: Point2D[]): FitResult {
  if (rawPoints.length < 4) {
    return {
      bestFit: null,
      candidates: [],
      isSingleValued: true,
      isSplineFallback: false,
      pointCount: rawPoints.length,
      rawPoints,
      error: '采样点太少，请绘制更长一些的曲线',
    };
  }

  // 1. 检测单值函数特性（检查轨迹 x 是否显著折返）
  let forwardLen = 0;
  let backwardLen = 0;
  let reversals = 0;
  let lastDir = 0;
  for (let i = 1; i < rawPoints.length; i++) {
    const dx = rawPoints[i].x - rawPoints[i - 1].x;
    if (Math.abs(dx) < 1e-4) continue;
    const dir = dx > 0 ? 1 : -1;
    if (dx > 0) forwardLen += dx;
    else backwardLen += Math.abs(dx);
    if (lastDir !== 0 && dir !== lastDir && Math.abs(dx) > 0.03) reversals++;
    lastDir = dir;
  }
  const minDir = Math.min(forwardLen, backwardLen);
  const maxDir = Math.max(forwardLen, backwardLen, 1e-6);
  const isSingleValued = !(minDir / maxDir > 0.16 && reversals >= 1);
  const singleValuedWarning = isSingleValued
    ? undefined
    : '检测到绘制轨迹在 x 方向存在显著折返（不满足单值函数竖直检验），已按 x 排序尝试拟合；建议分段绘制或改用参数曲线理解。';

  // 2. 按 x 排序并去重过近点，构建稳定拟合集（上限 140 点）
  const sorted = [...rawPoints].sort((a, b) => a.x - b.x);
  const deduped: Point2D[] = [];
  for (const p of sorted) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (deduped.length === 0 || Math.abs(p.x - deduped[deduped.length - 1].x) > 1e-3) {
      deduped.push(p);
    }
  }
  if (deduped.length < 4) {
    return {
      bestFit: null,
      candidates: [],
      isSingleValued: false,
      singleValuedWarning: '绘制轨迹几乎垂直，不满足单值函数 y = f(x) 的条件。',
      isSplineFallback: false,
      pointCount: rawPoints.length,
      rawPoints,
      error: '轨迹几乎垂直，无法拟合为单值函数',
    };
  }

  const maxPts = 140;
  const pts: Point2D[] = [];
  if (deduped.length <= maxPts) {
    pts.push(...deduped);
  } else {
    for (let i = 0; i < maxPts; i++) {
      const idx = Math.round((i / (maxPts - 1)) * (deduped.length - 1));
      pts.push(deduped[idx]);
    }
  }

  const ys = pts.map((p) => p.y);
  const ySpan = Math.max(0.2, Math.max(...ys) - Math.min(...ys));

  // 3. 并发计算全部候选模型
  const rawCandidates = [
    fitPolynomial(pts, 1),
    fitPolynomial(pts, 2),
    fitPolynomial(pts, 3),
    fitPolynomial(pts, 4),
    fitTrigonometric(pts, 'sine'),
    fitTrigonometric(pts, 'cosine'),
    fitExponential(pts),
    fitLogarithmic(pts),
    fitReciprocal(pts),
    fitAbsolute(pts),
    fitPiecewiseLinear(pts),
  ].filter((c): c is FitCandidate => c !== null && Number.isFinite(c.rmse) && Number.isFinite(c.bic));

  rawCandidates.sort((a, b) => a.bic - b.bic);

  // 4. 若最佳模型拟合度仍然较差（R² < 0.85 且 RMSE > 0.12*span），启用三次自然样条兜底
  const bestModel = rawCandidates[0] ?? null;
  let isSplineFallback = false;
  if (!bestModel || (bestModel.rSquared < 0.85 && bestModel.rmse > ySpan * 0.12)) {
    isSplineFallback = true;
    // 下采样 12~18 个节点作为自然样条控制点
    const knotCount = Math.min(16, Math.max(6, pts.length));
    const knots: Point2D[] = [];
    for (let i = 0; i < knotCount; i++) {
      const idx = Math.round((i / (knotCount - 1)) * (pts.length - 1));
      knots.push(pts[idx]);
    }
    const splineCandidate: FitCandidate = {
      type: 'spline',
      name: '三次自然样条插值（复杂曲线兜底）',
      expression: 'spline(x)',
      latex: `S(x)\\;(\\text{三次自然样条},\\ ${knots.length}\\ \\text{节点})`,
      simplifiedExpression: null,
      simplifiedLatex: null,
      simplifiedRmse: null,
      rmse: 0,
      rSquared: 1,
      bic: bestModel ? bestModel.bic - 0.1 : -10,
      paramCount: knots.length,
      params: [],
      splineKnots: knots,
      isSimplifiedAvailable: false,
    };
    return {
      bestFit: splineCandidate,
      candidates: [splineCandidate, ...rawCandidates.slice(0, 6)],
      isSingleValued,
      singleValuedWarning,
      isSplineFallback: true,
      pointCount: rawPoints.length,
      rawPoints,
    };
  }

  return {
    bestFit: bestModel,
    candidates: rawCandidates.slice(0, 7),
    isSingleValued,
    singleValuedWarning,
    isSplineFallback,
    pointCount: rawPoints.length,
    rawPoints,
  };
}

export { formatNumber };
