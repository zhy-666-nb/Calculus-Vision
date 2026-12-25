import type { DiscontinuityPoint, Point2D, SampledCurve } from '../types/calculus';
import type { CompiledExpression } from './expression';

/**
 * 分析表达式在给定区间内可能出现的符号垂直渐近线与分段边界
 */
export function detectAsymptotesAndBoundaries(
  compiled: CompiledExpression,
  xMin: number,
  xMax: number,
): DiscontinuityPoint[] {
  const points: DiscontinuityPoint[] = [];
  const norm = compiled.normalized.toLowerCase();

  const pushUnique = (x: number, type: DiscontinuityPoint['type'], note?: string) => {
    if (!Number.isFinite(x) || x < xMin - 0.1 || x > xMax + 0.1) return;
    if (!points.some((p) => Math.abs(p.x - x) < 1e-4 && p.type === type)) {
      points.push({ x, type, note });
    }
  };

  // 分段函数的切换边界点
  if (compiled.isPiecewise) {
    for (const branch of compiled.branches) {
      for (const b of branch.boundaryPoints) {
        pushUnique(b, 'boundary', '分段边界');
      }
    }
  }

  // tan(x) / sec(x) 的渐近线: pi/2 + k*pi
  if (/\b(tan|sec)\(\s*x\s*\)/.test(norm)) {
    const kStart = Math.floor((xMin - Math.PI / 2) / Math.PI) - 1;
    const kEnd = Math.ceil((xMax - Math.PI / 2) / Math.PI) + 1;
    for (let k = kStart; k <= kEnd; k++) {
      pushUnique(Math.PI / 2 + k * Math.PI, 'pole', '三角函数渐近线');
    }
  }

  // cot(x) / csc(x) 的渐近线: k*pi
  if (/\b(cot|csc)\(\s*x\s*\)/.test(norm)) {
    const kStart = Math.floor(xMin / Math.PI) - 1;
    const kEnd = Math.ceil(xMax / Math.PI) + 1;
    for (let k = kStart; k <= kEnd; k++) {
      pushUnique(k * Math.PI, 'pole', '三角函数渐近线');
    }
  }

  // 显式分母检查：1/x, a/(x-h), 1/(x^2-a)
  if (norm.includes('/')) {
    const xMinusMatches = norm.matchAll(/\/\(\s*x\s*([+-])\s*(\d+(?:\.\d+)?)\s*\)/g);
    for (const m of xMinusMatches) {
      const val = m[1] === '-' ? Number(m[2]) : -Number(m[2]);
      pushUnique(val, 'pole', '分母为零');
    }
    if (/\/x(?![a-zA-Z0-9])/.test(norm) || /\/\(x\)/.test(norm)) {
      pushUnique(0, 'pole', '分母 x = 0');
    }
    if (/\/\(x\^2\)/.test(norm) || /\/x\^2/.test(norm)) {
      pushUnique(0, 'pole', '分母 x² = 0');
    }
    const quadDiffMatches = norm.matchAll(/\/\(\s*x\^2\s*-\s*(\d+(?:\.\d+)?)\s*\)/g);
    for (const m of quadDiffMatches) {
      const c = Number(m[1]);
      if (c >= 0) {
        const r = Math.sqrt(c);
        pushUnique(r, 'pole', '分母为零');
        pushUnique(-r, 'pole', '分母为零');
      }
    }
  }

  // 检查常见对数边界
  if (/\b(ln|log|log10|log2)\(\s*x\s*\)/.test(norm)) {
    pushUnique(0, 'pole', '对数定义域边界 x = 0');
  }

  return points.sort((a, b) => a.x - b.x);
}

/**
 * 数值二分细化检查相邻采样点间是否存在极点或跳跃间断
 */
function refineDiscontinuity(
  fn: (x: number) => number,
  xL: number,
  xR: number,
  ySpan: number,
): DiscontinuityPoint | null {
  let lo = xL;
  let hi = xR;
  let yLo = fn(lo);
  let yHi = fn(hi);

  for (let iter = 0; iter < 18; iter++) {
    const mid = (lo + hi) * 0.5;
    const yMid = fn(mid);
    if (!Number.isFinite(yMid)) {
      return { x: mid, type: 'pole', note: '函数值未定义' };
    }
    const jumpL = Math.abs(yMid - yLo);
    const jumpR = Math.abs(yHi - yMid);
    if (jumpL >= jumpR) {
      hi = mid;
      yHi = yMid;
    } else {
      lo = mid;
      yLo = yMid;
    }
  }

  const finalJump = Math.abs(yHi - yLo);
  if (!Number.isFinite(yLo) || !Number.isFinite(yHi) || Math.max(Math.abs(yLo), Math.abs(yHi)) > ySpan * 4) {
    return { x: (lo + hi) * 0.5, type: 'pole', note: '垂直渐近线' };
  }
  if (finalJump > ySpan * 0.15) {
    return { x: (lo + hi) * 0.5, type: 'jump', note: '跳跃间断点' };
  }
  return null;
}

/**
 * 安全分段采样函数曲线：
 * - 遇到 NaN / Infinity / 越界值强制断段
 * - 遇到符号渐近线或分段边界强制断段
 * - 遇到大斜率异号跳变（例如 1/x 在 x=0 附近）进行二分检测并强制断段
 * - 绝不跨越无定义区域连线
 */
export function sampleFunctionSafely(
  compiled: CompiledExpression,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  samples = 720,
): SampledCurve {
  const segments: Point2D[][] = [];
  const asymptotes: number[] = [];
  const discontinuities: DiscontinuityPoint[] = [];

  if (compiled.error || xMax <= xMin || yMax <= yMin) {
    return { segments, asymptotes, discontinuities };
  }

  const knownPoints = detectAsymptotesAndBoundaries(compiled, xMin, xMax);
  for (const kp of knownPoints) {
    discontinuities.push(kp);
    if (kp.type === 'pole') asymptotes.push(kp.x);
  }

  const ySpan = Math.max(1e-6, yMax - yMin);
  const clipBound = ySpan * 6;
  const clipTop = yMax + clipBound;
  const clipBottom = yMin - clipBound;
  const dx = (xMax - xMin) / Math.max(100, samples);

  let currentSeg: Point2D[] = [];
  const flushSegment = () => {
    if (currentSeg.length >= 2) {
      segments.push(currentSeg);
    }
    currentSeg = [];
  };

  let prevX = xMin;
  let prevY = compiled.evaluate(prevX);
  let prevValid = Number.isFinite(prevY) && prevY >= clipBottom && prevY <= clipTop;
  if (prevValid) {
    currentSeg.push({ x: prevX, y: prevY });
  }

  for (let i = 1; i <= samples; i++) {
    const x = i === samples ? xMax : xMin + i * dx;
    const y = compiled.evaluate(x);
    const valid = Number.isFinite(y) && y >= clipBottom && y <= clipTop;

    // 检查 [prevX, x] 是否跨越已知渐近线/分段边界
    const crossedKnown = knownPoints.find((kp) => kp.x > prevX && kp.x <= x);
    if (crossedKnown) {
      if (crossedKnown.type === 'pole') {
        flushSegment();
        if (valid && Math.abs(x - crossedKnown.x) > 1e-6) {
          currentSeg.push({ x, y });
        }
        prevX = x;
        prevY = y;
        prevValid = valid && Math.abs(x - crossedKnown.x) > 1e-6;
        continue;
      } else if (crossedKnown.type === 'boundary') {
        // 分段边界处检查左右极限是否跳跃
        const eps = Math.min(dx * 0.01, 1e-5);
        const yLeft = compiled.evaluate(crossedKnown.x - eps);
        const yRight = compiled.evaluate(crossedKnown.x + eps);
        if (
          !Number.isFinite(yLeft) ||
          !Number.isFinite(yRight) ||
          Math.abs(yRight - yLeft) > ySpan * 0.08
        ) {
          if (Number.isFinite(yLeft) && yLeft >= clipBottom && yLeft <= clipTop) {
            currentSeg.push({ x: crossedKnown.x - eps, y: yLeft });
          }
          flushSegment();
          if (Number.isFinite(yRight) && yRight >= clipBottom && yRight <= clipTop) {
            currentSeg.push({ x: crossedKnown.x + eps, y: yRight });
          }
          discontinuities.push({ x: crossedKnown.x, type: 'jump', note: '分段跳跃' });
          prevX = x;
          prevY = y;
          prevValid = valid;
          continue;
        }
      }
    }

    if (!valid) {
      flushSegment();
      prevX = x;
      prevY = y;
      prevValid = false;
      continue;
    }

    if (prevValid) {
      const dy = Math.abs(y - prevY);
      const slope = dy / Math.max(1e-9, x - prevX);
      const oppositeSignJump = prevY * y < 0 && dy > ySpan * 0.45;
      const hugeJump = dy > ySpan * 0.75 && slope > (ySpan / (xMax - xMin)) * 28;

      if (oppositeSignJump || hugeJump) {
        const disc = refineDiscontinuity(compiled.evaluate, prevX, x, ySpan);
        if (disc) {
          flushSegment();
          if (!discontinuities.some((d) => Math.abs(d.x - disc.x) < 1e-3)) {
            discontinuities.push(disc);
          }
          if (disc.type === 'pole' && !asymptotes.some((a) => Math.abs(a - disc.x) < 1e-2)) {
            asymptotes.push(disc.x);
          }
          currentSeg.push({ x, y });
          prevX = x;
          prevY = y;
          prevValid = true;
          continue;
        }
      }
    }

    currentSeg.push({ x, y });
    prevX = x;
    prevY = y;
    prevValid = true;
  }

  flushSegment();

  // 确保段内没有任何点跨越渐近线（终极防御）
  const safeSegments: Point2D[][] = [];
  for (const seg of segments) {
    let part: Point2D[] = [];
    for (let i = 0; i < seg.length; i++) {
      const pt = seg[i];
      if (i > 0) {
        const prev = seg[i - 1];
        const hitsAsymptote = asymptotes.some((a) => prev.x < a && pt.x > a);
        if (hitsAsymptote) {
          if (part.length >= 2) safeSegments.push(part);
          part = [pt];
          continue;
        }
      }
      part.push(pt);
    }
    if (part.length >= 2) safeSegments.push(part);
  }

  return {
    segments: safeSegments,
    asymptotes: asymptotes.sort((a, b) => a - b),
    discontinuities: discontinuities.sort((a, b) => a.x - b.x),
  };
}
