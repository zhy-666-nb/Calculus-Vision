import type { RiemannMethod, RiemannRectangle, RiemannResult } from '../types/calculus';
import { computeDefiniteIntegral } from './definiteIntegral';
import { compileExpression, type CompiledExpression } from './expression';
import { formatExactValue, formatNumber, toLatex } from './symbolic';

/** 渲染端最大矩形数，超过时做等距聚合渲染以保证 60 FPS，但求和仍严格使用全部 n 个矩形 */
const MAX_RENDER_RECTS = 360;

/**
 * 计算黎曼和（支持 n = 1 ~ 10000，左端点 / 右端点 / 中点）
 */
export function computeRiemannSum(
  exprOrCompiled: string | CompiledExpression,
  a: number,
  b: number,
  rawN: number,
  method: RiemannMethod,
): RiemannResult {
  const compiled = typeof exprOrCompiled === 'string' ? compileExpression(exprOrCompiled) : exprOrCompiled;
  const n = Math.max(1, Math.min(10000, Math.round(rawN)));
  const dx = (b - a) / n;
  const reference = computeDefiniteIntegral(compiled, a, b);

  const isAggregatedRender = n > MAX_RENDER_RECTS;
  const rectangles: RiemannRectangle[] = [];
  let sum = 0;
  let geometricSum = 0;
  let positiveSum = 0;
  let negativeSum = 0;

  if (!compiled.error && Math.abs(dx) > 0) {
    const sampleRatio = method === 'left' ? 0 : method === 'right' ? 1 : 0.5;
    const binSize = isAggregatedRender ? n / MAX_RENDER_RECTS : 1;
    let currentBinIdx = 0;
    let binStartX = a;
    let binSumHeight = 0;
    let binCount = 0;

    for (let i = 0; i < n; i++) {
      const x0 = a + i * dx;
      const x1 = i === n - 1 ? b : a + (i + 1) * dx;
      const sampleX = x0 + sampleRatio * (x1 - x0);
      const y = compiled.evaluate(sampleX);
      const safeY = Number.isFinite(y) ? y : 0;
      const contrib = safeY * dx;

      sum += contrib;
      geometricSum += Math.abs(contrib);
      if (contrib >= 0) positiveSum += contrib;
      else negativeSum += contrib;

      if (!isAggregatedRender) {
        rectangles.push({
          x0,
          x1,
          sampleX,
          height: safeY,
          width: dx,
        });
      } else {
        const targetBin = Math.min(MAX_RENDER_RECTS - 1, Math.floor(i / binSize));
        if (targetBin !== currentBinIdx) {
          if (binCount > 0) {
            rectangles.push({
              x0: binStartX,
              x1: x0,
              sampleX: (binStartX + x0) * 0.5,
              height: binSumHeight / binCount,
              width: x0 - binStartX,
              isAggregated: true,
              count: binCount,
            });
          }
          currentBinIdx = targetBin;
          binStartX = x0;
          binSumHeight = safeY;
          binCount = 1;
        } else {
          binSumHeight += safeY;
          binCount++;
        }
      }
    }

    if (isAggregatedRender && binCount > 0) {
      rectangles.push({
        x0: binStartX,
        x1: b,
        sampleX: (binStartX + b) * 0.5,
        height: binSumHeight / binCount,
        width: b - binStartX,
        isAggregated: true,
        count: binCount,
      });
    }
  }

  const absError =
    !reference.hasSingularity && Number.isFinite(reference.signedIntegral)
      ? Math.abs(sum - reference.signedIntegral)
      : NaN;
  const relError =
    Number.isFinite(absError) && Math.abs(reference.signedIntegral) > 1e-8
      ? (absError / Math.abs(reference.signedIntegral)) * 100
      : null;

  const methodLabel = method === 'left' ? 'x_{i-1}' : method === 'right' ? 'x_i' : 'x_i^*';
  const aTex = formatExactValue(a).exactLatex ?? formatNumber(a, 3);
  const bTex = formatExactValue(b).exactLatex ?? formatNumber(b, 3);
  const texF = toLatex(compiled.raw);
  const formulaLatex = `\\sum_{i=1}^{${n}} f(${methodLabel})\\,\\Delta x \\approx \\int_{${aTex}}^{${bTex}} \\left(${texF}\\right)\\,dx`;

  return {
    a,
    b,
    n,
    method,
    dx,
    sum: Math.abs(sum) < 1e-12 ? 0 : sum,
    geometricSum,
    positiveSum,
    negativeSum,
    reference,
    absError,
    relError,
    rectangles,
    formulaLatex,
    isAggregatedRender,
  };
}
