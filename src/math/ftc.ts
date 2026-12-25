import type { Point2D } from '../types/calculus';
import { adaptiveGaussKronrod } from './definiteIntegral';
import { compileExpression, type CompiledExpression } from './expression';

export interface FTCTable {
  a: number;
  xMin: number;
  xMax: number;
  points: Point2D[];
  evaluateF: (x: number) => number;
  evaluateIntegral: (x: number) => number;
  hasSingularity: boolean;
}

/**
 * 构建微积分基本定理 F(x) = ∫_a^x f(t) dt 的高速累计积分采样表
 * 支持 x >= a 与 x < a 的完整方向性
 */
export function buildFTCTable(
  exprOrCompiled: string | CompiledExpression,
  a: number,
  xMin: number,
  xMax: number,
  steps = 240,
): FTCTable {
  const compiled = typeof exprOrCompiled === 'string' ? compileExpression(exprOrCompiled) : exprOrCompiled;
  const clampedA = Math.max(xMin, Math.min(xMax, a));
  const xs: number[] = [];
  const dx = (xMax - xMin) / steps;
  for (let i = 0; i <= steps; i++) {
    xs.push(i === steps ? xMax : xMin + i * dx);
  }
  // 确保 a 精确存在于采样表中
  let aIdx = xs.findIndex((v) => v >= clampedA);
  if (aIdx === -1) aIdx = xs.length - 1;
  if (Math.abs(xs[aIdx] - clampedA) > 1e-9) {
    xs.splice(aIdx, 0, clampedA);
  }

  const ys = new Array<number>(xs.length).fill(NaN);
  ys[aIdx] = 0;
  let hasSingularity = false;

  // 向右累积：F(x) = ∫_a^x f(t)dt
  let accRight = 0;
  for (let i = aIdx; i < xs.length - 1; i++) {
    const res = adaptiveGaussKronrod(compiled.evaluate, xs[i], xs[i + 1], 1e-7, 10);
    if (!res.ok || !Number.isFinite(res.value) || Math.abs(res.value) > 1e4) {
      hasSingularity = true;
      break;
    }
    accRight += res.value;
    ys[i + 1] = accRight;
  }

  // 向左累积：F(x) = -∫_x^a f(t)dt
  let accLeft = 0;
  for (let i = aIdx; i > 0; i--) {
    const res = adaptiveGaussKronrod(compiled.evaluate, xs[i], xs[i - 1], 1e-7, 10);
    if (!res.ok || !Number.isFinite(res.value) || Math.abs(res.value) > 1e4) {
      hasSingularity = true;
      break;
    }
    accLeft += res.value;
    ys[i - 1] = accLeft;
  }

  const points: Point2D[] = xs.map((x, idx) => ({ x, y: ys[idx] }));

  const evaluateIntegral = (x: number): number => {
    if (points.length === 0) return NaN;
    if (x <= points[0].x) return points[0].y;
    if (x >= points[points.length - 1].x) return points[points.length - 1].y;
    // 二分查找区间
    let lo = 0;
    let hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].x <= x) lo = mid;
      else hi = mid;
    }
    const p0 = points[lo];
    const p1 = points[hi];
    if (!Number.isFinite(p0.y) || !Number.isFinite(p1.y)) return NaN;
    const t = (x - p0.x) / Math.max(1e-12, p1.x - p0.x);
    return p0.y + t * (p1.y - p0.y);
  };

  return {
    a: clampedA,
    xMin,
    xMax,
    points,
    evaluateF: compiled.evaluate,
    evaluateIntegral,
    hasSingularity,
  };
}
