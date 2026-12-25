import type {
  DerivativeSubView,
  GestureType,
  HigherDerivativeItem,
  LabMode,
  MathFunctionItem,
  Point2D,
  RiemannResult,
  TaylorCurveItem,
  TaylorResult,
  Viewport2D,
} from '../types/calculus';
import { buildNaturalCubicSpline } from '../math/curveFitter';
import { sampleFunctionSafely } from '../math/domain';
import { compileExpression, type CompiledExpression } from '../math/expression';
import { buildNumericalAntiderivative } from '../math/integral';
import { formatNumber } from '../math/symbolic';
import { evaluateTaylorPolynomial } from '../math/taylor';

export interface RenderState2D {
  viewport: Viewport2D;
  mode: LabMode;
  functions: MathFunctionItem[];
  activeFunctionId: string;
  currentStroke: Point2D[];
  lastRawStroke: Point2D[];
  showRawStrokeOverlay: boolean;
  // 切线与导数几何动画 / 高阶导数
  derivativeSubView: DerivativeSubView;
  tangentX: number;
  secantDx: number;
  showDerivativeTrace: boolean;
  showTangentOverlay: boolean;
  showHigherDerivativesOnGraph: boolean;
  selectedDerivativeOrders: number[];
  higherDerivatives: HigherDerivativeItem[];
  hiddenDerivativeOrders: number[];
  focusedDerivativeOrder: number | null;
  // 泰勒展开
  showTaylorOnGraph: boolean;
  taylorCurves: TaylorCurveItem[];
  focusedTaylorOrder: number | null;
  taylorCenter: number;
  taylorResult: TaylorResult | null;
  taylorPrevResult: TaylorResult | null;
  showTaylorErrorBand: boolean;
  showTaylorPrevOrder: boolean;
  // 积分常数族
  integralConstantC: number;
  showAntiderivativeFamily: boolean;
  // 黎曼和
  riemannA: number;
  riemannB: number;
  riemannResult: RiemannResult | null;
  // 空中光标
  airCursor: Point2D | null; // 归一化 [0,1]
  airCursorPinching: boolean;
  airCursorDrawing: boolean;
  airDrawTrigger: 'pinch' | 'index';
  airPinchStrength: number;
  airGesture: GestureType;
  airProgress: number;
}

/** 计算适合当前视窗的 1-2-5 自适应网格步长 */
function niceStep(span: number, targetTicks = 10): number {
  const raw = span / Math.max(2, targetTicks);
  const mag = 10 ** Math.floor(Math.log10(Math.max(1e-9, raw)));
  const norm = raw / mag;
  if (norm < 1.5) return mag;
  if (norm < 3.5) return 2 * mag;
  if (norm < 7.5) return 5 * mag;
  return 10 * mag;
}

/** 坐标转换工具 */
export function worldToScreen(x: number, y: number, vp: Viewport2D, w: number, h: number): Point2D {
  return {
    x: ((x - vp.xMin) / (vp.xMax - vp.xMin)) * w,
    y: h - ((y - vp.yMin) / (vp.yMax - vp.yMin)) * h,
  };
}

export function screenToWorld(px: number, py: number, vp: Viewport2D, w: number, h: number): Point2D {
  return {
    x: vp.xMin + (px / Math.max(1, w)) * (vp.xMax - vp.xMin),
    y: vp.yMax - (py / Math.max(1, h)) * (vp.yMax - vp.yMin),
  };
}

/** 简单编译缓存，避免每帧重新 parse 表达式 */
const compiledCache = new Map<string, CompiledExpression>();
function getCompiledCached(expr: string): CompiledExpression {
  const existing = compiledCache.get(expr);
  if (existing) return existing;
  if (compiledCache.size > 60) compiledCache.clear();
  const c = compileExpression(expr);
  compiledCache.set(expr, c);
  return c;
}

/** 数值积分缓存 */
const numIntCache = new Map<string, (x: number, c: number) => number>();
function getNumericalIntegralCached(expr: string, vp: Viewport2D): (x: number, c: number) => number {
  const key = `${expr}|${vp.xMin.toFixed(1)}|${vp.xMax.toFixed(1)}`;
  const existing = numIntCache.get(key);
  if (existing) return existing;
  if (numIntCache.size > 16) numIntCache.clear();
  const fn = buildNumericalAntiderivative(expr, vp.xMin, vp.xMax);
  numIntCache.set(key, fn);
  return fn;
}

/** 轻柔粒子尾迹 */
interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

/**
 * 60 FPS 高 DPI 二维数学实验室渲染引擎
 */
export class Graph2DEngine {
  private particles: SparkParticle[] = [];

  public spawnParticles(sx: number, sy: number, color = '#38bdf8'): void {
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        x: sx + (Math.random() - 0.5) * 4,
        y: sy + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 28,
        vy: (Math.random() - 0.5) * 28,
        life: 1,
        color,
      });
    }
    if (this.particles.length > 90) {
      this.particles.splice(0, this.particles.length - 90);
    }
  }

  public render(ctx: CanvasRenderingContext2D, width: number, height: number, state: RenderState2D, dtSec = 0.016): void {
    const { viewport: vp } = state;

    // 1. 深空底色与极淡径向光晕
    ctx.save();
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      0,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    bgGrad.addColorStop(0, '#0a0f1a');
    bgGrad.addColorStop(0.55, '#06090f');
    bgGrad.addColorStop(1, '#04060a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // 2. 精细自适应坐标网格
    this.drawGrid(ctx, width, height, vp);

    // 3. 黎曼和与正负面积底色（置于曲线下层避免遮挡曲线）
    if (state.mode === 'riemann' && state.riemannResult) {
      this.drawRiemannLayer(ctx, width, height, state);
    }

    // 4. 原始手绘轨迹虚线对比层
    if (state.showRawStrokeOverlay && state.lastRawStroke.length >= 2) {
      this.drawPolyline(ctx, width, height, vp, state.lastRawStroke, 'rgba(148, 163, 184, 0.55)', 2, [6, 5], false);
    }

    // 5. 函数曲线渲染（含定义域断段与垂直渐近线虚线）
    for (const fn of state.functions) {
      if (!fn.visible) continue;
      // 开启高阶导数图层时由专属阶梯层统一绘制各阶曲线，避免与既有派生导函数重复叠加
      if (state.showHigherDerivativesOnGraph && fn.role === 'derivative') {
        continue;
      }
      if (fn.role === 'spline' && fn.splineKnots && fn.splineKnots.length >= 2) {
        this.drawSplineCurve(ctx, width, height, vp, fn.splineKnots, fn.color);
        continue;
      }
      if (fn.role === 'integral') {
        this.drawIntegralCurveLayer(ctx, width, height, vp, fn, state);
        continue;
      }
      if (fn.error) continue;
      const compiled = getCompiledCached(fn.expression);
      const isActive = fn.id === state.activeFunctionId;
      const sampled = sampleFunctionSafely(compiled, vp.xMin, vp.xMax, vp.yMin, vp.yMax, 760);

      // 垂直渐近线虚线
      if (sampled.asymptotes.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.42)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 6]);
        for (const ax of sampled.asymptotes) {
          const sx = worldToScreen(ax, 0, vp, width, height).x;
          if (sx < -2 || sx > width + 2) continue;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, height);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 分段发光曲线（绝不跨段连接）
      ctx.save();
      ctx.strokeStyle = fn.color;
      ctx.lineWidth = isActive ? 2.8 : 2.15;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = fn.color;
      ctx.shadowBlur = isActive ? 14 : 8;
      for (const seg of sampled.segments) {
        ctx.beginPath();
        for (let i = 0; i < seg.length; i++) {
          const p = worldToScreen(seg[i].x, seg[i].y, vp, width, height);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. 跨模式自由叠加层（仅在 2D 视图下渲染，避免重复双竖线打架）
    const is2DView = state.mode !== 'revolution' && state.mode !== 'ftc';
    const shouldDrawHigher =
      is2DView && state.showHigherDerivativesOnGraph && state.selectedDerivativeOrders.length > 0;
    const shouldDrawTaylor =
      is2DView && state.showTaylorOnGraph && state.taylorCurves.length > 0;
    const shouldDrawTangent =
      is2DView &&
      ((state.mode === 'derivative' && state.derivativeSubView === 'tangent') || state.showTangentOverlay);

    if (shouldDrawTaylor) {
      this.drawTaylorLayer(ctx, width, height, state);
    }
    if (shouldDrawHigher) {
      // 在泰勒模式下若同时开着泰勒，不重复画导数竖线，保持画面干净
      const showProbeLine = !(shouldDrawTaylor && state.mode === 'taylor');
      this.drawHigherDerivativesLayer(ctx, width, height, state, showProbeLine);
    }
    if (shouldDrawTangent) {
      this.drawTangentOverlay(ctx, width, height, state);
    }

    // 7. 黎曼和区间端点手柄 a, b
    if (state.mode === 'riemann') {
      this.drawBoundHandles(ctx, width, height, vp, state.riemannA, state.riemannB);
    }

    // 8. 正在绘制中的发光轨迹
    if (state.currentStroke.length >= 2) {
      this.drawPolyline(ctx, width, height, vp, state.currentStroke, '#67e8f9', 3.4, [], true);
      const tail = state.currentStroke[state.currentStroke.length - 1];
      const sp = worldToScreen(tail.x, tail.y, vp, width, height);
      this.spawnParticles(sp.x, sp.y, '#67e8f9');
    }

    // 9. 更新并绘制柔和粒子光尘
    this.updateAndDrawParticles(ctx, dtSec);

    // 10. 空中手势光标与蓄力进度环
    if (state.airCursor) {
      this.drawAirCursor(ctx, width, height, state);
    }
  }

  private drawGrid(ctx: CanvasRenderingContext2D, width: number, height: number, vp: Viewport2D): void {
    const xStep = niceStep(vp.xMax - vp.xMin, 11);
    const yStep = niceStep(vp.yMax - vp.yMin, 7);
    const xSub = xStep / 4;
    const ySub = yStep / 4;

    ctx.save();
    // 次网格线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.ceil(vp.xMin / xSub) * xSub; x <= vp.xMax; x += xSub) {
      const px = worldToScreen(x, 0, vp, width, height).x;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = Math.ceil(vp.yMin / ySub) * ySub; y <= vp.yMax; y += ySub) {
      const py = worldToScreen(0, y, vp, width, height).y;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();

    // 主网格线
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.ceil(vp.xMin / xStep) * xStep; x <= vp.xMax; x += xStep) {
      const px = worldToScreen(x, 0, vp, width, height).x;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = Math.ceil(vp.yMin / yStep) * yStep; y <= vp.yMax; y += yStep) {
      const py = worldToScreen(0, y, vp, width, height).y;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();

    // 坐标轴
    const origin = worldToScreen(0, 0, vp, width, height);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
    ctx.lineWidth = 1.4;
    if (origin.y >= 0 && origin.y <= height) {
      ctx.beginPath();
      ctx.moveTo(0, origin.y);
      ctx.lineTo(width, origin.y);
      ctx.stroke();
    }
    if (origin.x >= 0 && origin.x <= width) {
      ctx.beginPath();
      ctx.moveTo(origin.x, 0);
      ctx.lineTo(origin.x, height);
      ctx.stroke();
    }

    // 刻度文字
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '11px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const xLabelY = Math.max(8, Math.min(height - 18, origin.y + 6));
    for (let x = Math.ceil(vp.xMin / xStep) * xStep; x <= vp.xMax; x += xStep) {
      if (Math.abs(x) < xStep * 0.05) continue;
      const px = worldToScreen(x, 0, vp, width, height).x;
      if (px < 20 || px > width - 20) continue;
      ctx.fillText(formatNumber(x, 3), px, xLabelY);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const yLabelX = Math.max(30, Math.min(width - 8, origin.x - 8));
    for (let y = Math.ceil(vp.yMin / yStep) * yStep; y <= vp.yMax; y += yStep) {
      if (Math.abs(y) < yStep * 0.05) continue;
      const py = worldToScreen(0, y, vp, width, height).y;
      if (py < 18 || py > height - 18) continue;
      ctx.fillText(formatNumber(y, 3), yLabelX, py);
    }
    // 原点标 0
    if (origin.x > 16 && origin.x < width - 16 && origin.y > 16 && origin.y < height - 16) {
      ctx.fillText('0', origin.x - 6, origin.y + 12);
    }
    ctx.restore();
  }

  private drawPolyline(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    vp: Viewport2D,
    pts: Point2D[],
    color: string,
    lineWidth: number,
    dash: number[],
    glow: boolean,
  ): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = worldToScreen(pts[i].x, pts[i].y, vp, width, height);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawSplineCurve(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    vp: Viewport2D,
    knots: Point2D[],
    color: string,
  ): void {
    const splineFn = buildNaturalCubicSpline(knots);
    const xStart = knots[0].x;
    const xEnd = knots[knots.length - 1].x;
    const steps = 260;
    const pts: Point2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const x = xStart + ((xEnd - xStart) * i) / steps;
      const y = splineFn(x);
      if (Number.isFinite(y)) pts.push({ x, y });
    }
    if (pts.length >= 2) {
      this.drawPolyline(ctx, width, height, vp, pts, color, 2.6, [], true);
    }
  }

  private drawIntegralCurveLayer(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    vp: Viewport2D,
    fn: MathFunctionItem,
    state: RenderState2D,
  ): void {
    const offsets = state.showAntiderivativeFamily ? [-3, -1.5, 0, 1.5, 3] : [0];
    const baseC = state.integralConstantC;

    if (fn.isElementary !== false) {
      const compiled = getCompiledCached(fn.expression);
      const sampled = sampleFunctionSafely(compiled, vp.xMin, vp.xMax, vp.yMin - 10, vp.yMax + 10, 520);
      for (const offset of offsets) {
        const isMain = offset === 0;
        const cVal = baseC + offset;
        ctx.save();
        ctx.strokeStyle = isMain ? '#f59e0b' : 'rgba(245, 158, 11, 0.28)';
        ctx.lineWidth = isMain ? 2.6 : 1.3;
        if (isMain) {
          ctx.shadowColor = '#f59e0b';
          ctx.shadowBlur = 12;
        }
        for (const seg of sampled.segments) {
          ctx.beginPath();
          for (let i = 0; i < seg.length; i++) {
            const p = worldToScreen(seg[i].x, seg[i].y + cVal, vp, width, height);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      // 非初等原函数：真实自适应数值积分曲线
      const numFn = getNumericalIntegralCached(fn.expression, vp);
      const steps = 160;
      const basePts: Point2D[] = [];
      for (let i = 0; i <= steps; i++) {
        const x = vp.xMin + ((vp.xMax - vp.xMin) * i) / steps;
        const y = numFn(x, 0);
        if (Number.isFinite(y)) basePts.push({ x, y });
      }
      for (const offset of offsets) {
        const isMain = offset === 0;
        const cVal = baseC + offset;
        const shifted = basePts.map((p) => ({ x: p.x, y: p.y + cVal }));
        this.drawPolyline(
          ctx,
          width,
          height,
          vp,
          shifted,
          isMain ? '#f59e0b' : 'rgba(245, 158, 11, 0.28)',
          isMain ? 2.6 : 1.3,
          isMain ? [7, 4] : [],
          isMain,
        );
      }
    }
  }

  private drawRiemannLayer(ctx: CanvasRenderingContext2D, width: number, height: number, state: RenderState2D): void {
    const { viewport: vp, riemannResult } = state;
    if (!riemannResult) return;
    const originY = worldToScreen(0, 0, vp, width, height).y;

    ctx.save();
    for (const rect of riemannResult.rectangles) {
      if (!Number.isFinite(rect.height)) continue;
      const p0 = worldToScreen(rect.x0, rect.height, vp, width, height);
      const p1 = worldToScreen(rect.x1, 0, vp, width, height);
      const x = Math.min(p0.x, p1.x);
      const rw = Math.max(0.8, Math.abs(p1.x - p0.x));
      const yTop = Math.min(p0.y, originY);
      const rh = Math.abs(p0.y - originY);

      const isPos = rect.height >= 0;
      ctx.fillStyle = isPos ? 'rgba(56, 189, 248, 0.24)' : 'rgba(251, 113, 133, 0.26)';
      ctx.strokeStyle = isPos ? 'rgba(56, 189, 248, 0.65)' : 'rgba(251, 113, 133, 0.7)';
      ctx.lineWidth = riemannResult.rectangles.length > 160 ? 0.45 : 1;
      ctx.fillRect(x, yTop, rw, rh);
      if (rw > 1.5) {
        ctx.strokeRect(x, yTop, rw, rh);
      }
    }
    ctx.restore();
  }

  private drawBoundHandles(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    vp: Viewport2D,
    a: number,
    b: number,
  ): void {
    const drawHandle = (xVal: number, label: string, color: string) => {
      const p = worldToScreen(xVal, 0, vp, width, height);
      if (p.x < -20 || p.x > width + 20) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p.x, 0);
      ctx.lineTo(p.x, height);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = '#090d16';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = color;
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = 'bold 11px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${label}=${formatNumber(xVal, 2)}`, p.x, p.y - 12);
      ctx.restore();
    };
    drawHandle(a, 'a', '#38bdf8');
    drawHandle(b, 'b', '#f59e0b');
  }

  private drawTangentOverlay(ctx: CanvasRenderingContext2D, width: number, height: number, state: RenderState2D): void {
    const { viewport: vp, functions, activeFunctionId, tangentX, secantDx, showDerivativeTrace } = state;
    const activeFn = functions.find((f) => f.id === activeFunctionId && f.role !== 'spline') ?? functions[0];
    if (!activeFn || activeFn.error || activeFn.role === 'spline') return;

    const compiled = getCompiledCached(activeFn.expression);
    const x1 = tangentX;
    const y1 = compiled.evaluate(x1);
    if (!Number.isFinite(y1)) return;

    const x2 = tangentX + secantDx;
    const y2 = compiled.evaluate(x2);
    const h = 1e-5;
    const yP = compiled.evaluate(x1 + h);
    const yM = compiled.evaluate(x1 - h);
    const trueSlope = Number.isFinite(yP) && Number.isFinite(yM) ? (yP - yM) / (2 * h) : NaN;
    const secantSlope = Number.isFinite(y2) && Math.abs(secantDx) > 1e-7 ? (y2 - y1) / secantDx : trueSlope;

    const p1 = worldToScreen(x1, y1, vp, width, height);

    ctx.save();
    // 1. 实时形成中的导函数轨迹（左侧已扫过区间）
    if (showDerivativeTrace && Number.isFinite(trueSlope)) {
      const derPts: Point2D[] = [];
      const traceStart = vp.xMin;
      const traceEnd = Math.min(vp.xMax, x1);
      const steps = 160;
      for (let i = 0; i <= steps; i++) {
        const tx = traceStart + ((traceEnd - traceStart) * i) / steps;
        const yp = compiled.evaluate(tx + h);
        const ym = compiled.evaluate(tx - h);
        if (Number.isFinite(yp) && Number.isFinite(ym)) {
          const s = (yp - ym) / (2 * h);
          if (Number.isFinite(s) && Math.abs(s) < (vp.yMax - vp.yMin) * 4) {
            derPts.push({ x: tx, y: s });
          } else if (derPts.length >= 2) {
            this.drawPolyline(ctx, width, height, vp, derPts, 'rgba(168, 85, 247, 0.85)', 2.4, [], true);
            derPts.length = 0;
          }
        }
      }
      if (derPts.length >= 2) {
        this.drawPolyline(ctx, width, height, vp, derPts, 'rgba(168, 85, 247, 0.85)', 2.4, [], true);
      }
    }

    // 2. 绘制真实切线（紫色长虚/实线）
    if (Number.isFinite(trueSlope)) {
      const xa = vp.xMin - 1;
      const xb = vp.xMax + 1;
      const la = worldToScreen(xa, y1 + trueSlope * (xa - x1), vp, width, height);
      const lb = worldToScreen(xb, y1 + trueSlope * (xb - x1), vp, width, height);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#a855f7';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(la.x, la.y);
      ctx.lineTo(lb.x, lb.y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // 3. 绘制割线与 Δx / Δy 直角三角形
    if (Number.isFinite(y2) && secantDx > 0.025) {
      const p2 = worldToScreen(x2, y2, vp, width, height);
      const pCorner = worldToScreen(x2, y1, vp, width, height);

      // 直角三角形
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(pCorner.x, pCorner.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // 割线
      const xa = vp.xMin - 1;
      const xb = vp.xMax + 1;
      const sa = worldToScreen(xa, y1 + secantSlope * (xa - x1), vp, width, height);
      const sb = worldToScreen(xb, y1 + secantSlope * (xb - x1), vp, width, height);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Δx / Δy 标签
      ctx.fillStyle = '#fcd34d';
      ctx.font = '11px "Inter", system-ui, sans-serif';
      ctx.fillText(`Δx=${formatNumber(secantDx, 3)}`, (p1.x + pCorner.x) * 0.5 - 16, pCorner.y + 14);
      ctx.fillText(`Δy=${formatNumber(y2 - y1, 3)}`, pCorner.x + 6, (pCorner.y + p2.y) * 0.5);

      // 第二动点
      ctx.beginPath();
      ctx.arc(p2.x, p2.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.strokeStyle = '#0b101a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 4. 映射切线斜率到导函数图像点 (x1, f'(x1))
    if (Number.isFinite(trueSlope)) {
      const pd = worldToScreen(x1, trueSlope, vp, width, height);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(pd.x, pd.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(pd.x, pd.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#a855f7';
      ctx.shadowColor = '#a855f7';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#e9d5ff';
      ctx.font = '11px "Inter", system-ui, sans-serif';
      ctx.fillText(`f'(${formatNumber(x1, 2)}) = ${formatNumber(trueSlope, 3)}`, pd.x + 10, pd.y - 6);
    }

    // 5. 切点主手柄
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#05070b';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 绘制高阶导数阶梯叠加层（仅渲染用户选中的阶次，支持单阶聚焦降噪与竖直探针虚线）
   */
  private drawHigherDerivativesLayer(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: RenderState2D,
    showProbeLine = true,
  ): void {
    const {
      viewport: vp,
      functions,
      activeFunctionId,
      tangentX,
      selectedDerivativeOrders,
      higherDerivatives,
      hiddenDerivativeOrders,
      focusedDerivativeOrder,
    } = state;
    const hasFocus = focusedDerivativeOrder !== null;
    const activeItems = higherDerivatives.filter(
      (item) =>
        selectedDerivativeOrders.includes(item.order) &&
        !item.error &&
        item.expression.trim() &&
        !hiddenDerivativeOrders.includes(item.order),
    );

    // 1. 绘制各阶可见导函数曲线
    for (const item of activeItems) {
      const isFocused = focusedDerivativeOrder === item.order;
      const compiled = getCompiledCached(item.expression);
      const sampled = sampleFunctionSafely(compiled, vp.xMin, vp.xMax, vp.yMin, vp.yMax, 680);

      ctx.save();
      ctx.globalAlpha = hasFocus ? (isFocused ? 1 : 0.2) : 0.92;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = isFocused ? 3.0 : hasFocus ? 1.4 : 2.1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (!hasFocus || isFocused) {
        ctx.shadowColor = item.color;
        ctx.shadowBlur = isFocused ? 14 : 8;
      }
      for (const seg of sampled.segments) {
        ctx.beginPath();
        for (let i = 0; i < seg.length; i++) {
          const p = worldToScreen(seg[i].x, seg[i].y, vp, width, height);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    if (!showProbeLine) return;

    // 2. 绘制竖直探针虚线与交点光点
    const probeScreen = worldToScreen(tangentX, 0, vp, width, height);
    if (probeScreen.x >= -10 && probeScreen.x <= width + 10) {
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(probeScreen.x, 0);
      ctx.lineTo(probeScreen.x, height);
      ctx.stroke();
      ctx.setLineDash([]);

      // 原函数交点
      const activeFn = functions.find((f) => f.id === activeFunctionId) ?? functions[0];
      if (activeFn && activeFn.visible && !activeFn.error && activeFn.role !== 'spline') {
        const y0 = getCompiledCached(activeFn.expression).evaluate(tangentX);
        if (Number.isFinite(y0) && y0 >= vp.yMin && y0 <= vp.yMax) {
          const p0 = worldToScreen(tangentX, y0, vp, width, height);
          ctx.beginPath();
          ctx.arc(p0.x, p0.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#05070b';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = activeFn.color;
          ctx.stroke();
        }
      }

      // 各阶导数交点
      for (const item of activeItems) {
        const isFocused = focusedDerivativeOrder === item.order;
        const val = getCompiledCached(item.expression).evaluate(tangentX);
        if (!Number.isFinite(val) || val < vp.yMin || val > vp.yMax) continue;
        const pt = worldToScreen(tangentX, val, vp, width, height);
        ctx.globalAlpha = hasFocus ? (isFocused ? 1 : 0.25) : 0.95;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isFocused ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        ctx.strokeStyle = '#05070b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // x 轴上方探针手柄与标签
      const axisY = Math.max(24, Math.min(height - 32, probeScreen.y));
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(probeScreen.x, axisY, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#090d16';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`x₀=${formatNumber(tangentX, 2)}`, probeScreen.x, axisY - 10);
      ctx.restore();
    }
  }

  /**
   * 绘制多阶泰勒展开多项式、主阶余项误差阴影带、单阶上一阶淡虚线对比及展开中心拖动手柄
   */
  private drawTaylorLayer(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: RenderState2D,
  ): void {
    const {
      viewport: vp,
      functions,
      activeFunctionId,
      taylorCenter,
      taylorCurves,
      focusedTaylorOrder,
      taylorPrevResult,
      showTaylorErrorBand,
      showTaylorPrevOrder,
    } = state;

    const validCurves = taylorCurves.filter((c) => c.result.isValidAtCenter);
    if (validCurves.length === 0) return;

    const highestCurve = validCurves[validCurves.length - 1];
    const primaryCurve =
      focusedTaylorOrder !== null
        ? validCurves.find((c) => c.order === focusedTaylorOrder) ?? highestCurve
        : highestCurve;
    const hasFocus = focusedTaylorOrder !== null && validCurves.length > 1;

    const ySpan = vp.yMax - vp.yMin;
    const clipLo = vp.yMin - ySpan * 2.5;
    const clipHi = vp.yMax + ySpan * 2.5;
    const activeFn = functions.find((f) => f.id === activeFunctionId) ?? functions[0];
    const baseCompiled = activeFn && !activeFn.error && activeFn.role !== 'spline'
      ? getCompiledCached(activeFn.expression)
      : null;

    // 1. 余项误差阴影带（仅对主选中/聚焦阶绘制，避免多层阴影浑浊）
    if (showTaylorErrorBand && baseCompiled) {
      const steps = 280;
      const maxBandGap = ySpan * 1.5;
      ctx.save();
      ctx.fillStyle = 'rgba(45, 212, 191, 0.11)';
      let runUpper: Point2D[] = [];
      let runLower: Point2D[] = [];

      const flushRun = () => {
        if (runUpper.length >= 2) {
          ctx.beginPath();
          for (let i = 0; i < runUpper.length; i++) {
            const sp = worldToScreen(runUpper[i].x, runUpper[i].y, vp, width, height);
            if (i === 0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
          }
          for (let i = runLower.length - 1; i >= 0; i--) {
            const sp = worldToScreen(runLower[i].x, runLower[i].y, vp, width, height);
            ctx.lineTo(sp.x, sp.y);
          }
          ctx.closePath();
          ctx.fill();
        }
        runUpper = [];
        runLower = [];
      };

      for (let i = 0; i <= steps; i++) {
        const x = vp.xMin + ((vp.xMax - vp.xMin) * i) / steps;
        const fx = baseCompiled.evaluate(x);
        const tx = evaluateTaylorPolynomial(primaryCurve.result.coefficients, primaryCurve.result.center, x);
        if (
          Number.isFinite(fx) &&
          Number.isFinite(tx) &&
          Math.abs(fx - tx) <= maxBandGap &&
          fx >= clipLo &&
          fx <= clipHi &&
          tx >= clipLo &&
          tx <= clipHi
        ) {
          runUpper.push({ x, y: Math.max(fx, tx) });
          runLower.push({ x, y: Math.min(fx, tx) });
        } else {
          flushRun();
        }
      }
      flushRun();
      ctx.restore();
    }

    // 工具：安全分段绘制泰勒多项式（防止远离展开点时出现满屏竖直线伪影）
    const drawPoly = (
      coeffs: number[],
      center: number,
      color: string,
      lineWidth: number,
      alpha: number,
      dash: number[],
      glow: boolean,
    ) => {
      const steps = 420;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash(dash);
      if (glow) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
      }
      let drawing = false;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const x = vp.xMin + ((vp.xMax - vp.xMin) * i) / steps;
        const y = evaluateTaylorPolynomial(coeffs, center, x);
        if (!Number.isFinite(y) || y < clipLo || y > clipHi) {
          drawing = false;
          continue;
        }
        const sp = worldToScreen(x, y, vp, width, height);
        if (!drawing) {
          ctx.moveTo(sp.x, sp.y);
          drawing = true;
        } else {
          ctx.lineTo(sp.x, sp.y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    // 2. 仅单阶时支持可选的上一阶 T_{n-1} 淡虚线对比
    if (validCurves.length === 1 && showTaylorPrevOrder && taylorPrevResult && taylorPrevResult.isValidAtCenter) {
      drawPoly(
        taylorPrevResult.coefficients,
        taylorPrevResult.center,
        'rgba(148, 163, 184, 0.48)',
        1.5,
        1,
        [6, 5],
        false,
      );
    }

    // 3. 逐条绘制所有已选阶次的泰勒逼近多项式
    for (const curve of validCurves) {
      const isPrimary = curve.order === primaryCurve.order;
      const isFocused = focusedTaylorOrder === curve.order;
      const alpha = hasFocus ? (isFocused ? 1 : 0.25) : isPrimary ? 1 : 0.85;
      const lineWidth = hasFocus ? (isFocused ? 2.9 : 1.4) : isPrimary ? 2.8 : 1.9;
      const glow = !hasFocus ? isPrimary : isFocused;
      drawPoly(
        curve.result.coefficients,
        curve.result.center,
        curve.color,
        lineWidth,
        alpha,
        [],
        glow,
      );
    }

    // 4. 展开中心 x0 竖直虚线与拖动手柄
    const x0Screen = worldToScreen(taylorCenter, 0, vp, width, height);
    if (x0Screen.x >= -20 && x0Screen.x <= width + 20) {
      ctx.save();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(x0Screen.x, 0);
      ctx.lineTo(x0Screen.x, height);
      ctx.stroke();
      ctx.setLineDash([]);

      const y0 = baseCompiled ? baseCompiled.evaluate(taylorCenter) : 0;
      const handleY = Number.isFinite(y0) ? worldToScreen(taylorCenter, y0, vp, width, height).y : x0Screen.y;
      const clampedY = Math.max(24, Math.min(height - 32, handleY));

      ctx.beginPath();
      ctx.arc(x0Screen.x, clampedY, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#05070b';
      ctx.fill();
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2.6;
      ctx.shadowColor = '#2dd4bf';
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#99f6e4';
      ctx.font = 'bold 11px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`x₀=${formatNumber(taylorCenter, 2)}`, x0Screen.x, clampedY - 12);
      ctx.restore();
    }
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dtSec: number): void {
    if (this.particles.length === 0) return;
    ctx.save();
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtSec * 2.1;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      ctx.globalAlpha = p.life * 0.7;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8 + p.life * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAirCursor(ctx: CanvasRenderingContext2D, width: number, height: number, state: RenderState2D): void {
    if (!state.airCursor) return;
    const cx = state.airCursor.x * width;
    const cy = state.airCursor.y * height;
    const isDrawing = state.airCursorDrawing;
    const color = isDrawing ? '#f59e0b' : state.airCursorPinching ? '#22d3ee' : '#38bdf8';

    ctx.save();
    // 蓄力进度环（非绘制状态下显示）
    if (!isDrawing && state.airProgress > 0.02 && state.airProgress < 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, 24, -Math.PI / 2, -Math.PI / 2 + state.airProgress * Math.PI * 2);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 捏合接近程度弧（在捏合绘制模式下给予直观视觉反馈）
    if (!isDrawing && state.airDrawTrigger === 'pinch' && state.airPinchStrength > 0.08) {
      ctx.beginPath();
      ctx.arc(cx, cy, 19, -Math.PI / 2, -Math.PI / 2 + state.airPinchStrength * Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // 落笔脉动外环
    if (isDrawing) {
      const pulse = 16 + Math.sin(performance.now() * 0.014) * 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, isDrawing ? 9 : 13, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = color;
    ctx.shadowBlur = isDrawing ? 18 : 14;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, isDrawing ? 4 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = isDrawing ? '#fef08a' : '#f8fafc';
    ctx.fill();
    ctx.shadowBlur = 0;

    // 紧凑高对比中文状态胶囊
    const label = isDrawing
      ? '正在空中绘制 · 松开拟合'
      : state.mode === 'derivative'
        ? '捏合左右拖动切点'
        : state.mode === 'riemann'
          ? '捏合拖动端点 a/b'
          : state.airDrawTrigger === 'index'
            ? '伸出食指开始画'
            : '捏合开始画函数';

    ctx.font = '11px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = textW + 16;
    const pillH = 22;
    const pillX = Math.max(12, Math.min(width - pillW - 12, cx + 18));
    const pillY = Math.max(12, Math.min(height - pillH - 12, cy - pillH * 0.5));

    ctx.fillStyle = isDrawing ? 'rgba(69, 26, 3, 0.82)' : 'rgba(10, 15, 28, 0.78)';
    ctx.strokeStyle = isDrawing ? 'rgba(245, 158, 11, 0.6)' : 'rgba(56, 189, 248, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isDrawing ? '#fde68a' : '#bae6fd';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, pillX + 8, pillY + pillH * 0.5 + 0.5);
    ctx.restore();
  }
}
