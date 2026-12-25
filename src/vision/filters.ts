import type { Point2D } from '../types/calculus';

/**
 * One-Euro Low-Pass Filter（低延迟自适应手部防抖滤波器）
 * 在静止或缓慢移动时强烈平滑抖动，在快速移动时自动提高截止频率消除滞后。
 */
export class OneEuroFilter1D {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(minCutoff = 1.4, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  public setParams(minCutoff: number, beta: number): void {
    this.minCutoff = Math.max(0.1, minCutoff);
    this.beta = Math.max(0, beta);
  }

  public reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * Math.max(1e-4, cutoff));
    return 1 / (1 + tau / Math.max(1e-4, dt));
  }

  public filter(value: number, timestampSec: number): number {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = value;
      this.tPrev = timestampSec;
      return value;
    }
    const dt = Math.max(1 / 240, Math.min(0.25, timestampSec - this.tPrev));
    const dx = (value - this.xPrev) / dt;
    const aD = this.alpha(this.dCutoff, dt);
    const edx = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    const aX = this.alpha(cutoff, dt);
    const filtered = aX * value + (1 - aX) * this.xPrev;

    this.xPrev = filtered;
    this.dxPrev = edx;
    this.tPrev = timestampSec;
    return filtered;
  }
}

export class OneEuroFilter2D {
  private fx: OneEuroFilter1D;
  private fy: OneEuroFilter1D;

  constructor(minCutoff = 1.4, beta = 0.04) {
    this.fx = new OneEuroFilter1D(minCutoff, beta);
    this.fy = new OneEuroFilter1D(minCutoff, beta);
  }

  public setParams(minCutoff: number, beta: number): void {
    this.fx.setParams(minCutoff, beta);
    this.fy.setParams(minCutoff, beta);
  }

  public reset(): void {
    this.fx.reset();
    this.fy.reset();
  }

  public filter(pt: Point2D, timestampMs: number): Point2D {
    const tSec = timestampMs / 1000;
    return {
      x: this.fx.filter(pt.x, tSec),
      y: this.fy.filter(pt.y, tSec),
    };
  }
}

/**
 * 轨迹移动平均 + 最小间距降噪（用于空中/鼠标手绘曲线后处理）
 */
export function smoothStrokePoints(points: Point2D[], windowSize = 3): Point2D[] {
  if (points.length <= 2) return [...points];
  const half = Math.max(1, Math.floor(windowSize / 2));
  const out: Point2D[] = [];
  for (let i = 0; i < points.length; i++) {
    let sx = 0;
    let sy = 0;
    let count = 0;
    // 保留首尾端点稳定
    if (i === 0 || i === points.length - 1) {
      out.push({ ...points[i] });
      continue;
    }
    for (let j = Math.max(0, i - half); j <= Math.min(points.length - 1, i + half); j++) {
      sx += points[j].x;
      sy += points[j].y;
      count++;
    }
    out.push({ x: sx / count, y: sy / count });
  }
  return out;
}
