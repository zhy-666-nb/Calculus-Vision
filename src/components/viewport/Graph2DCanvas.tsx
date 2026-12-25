import { useEffect, useRef, type MutableRefObject } from 'react';
import { Graph2DEngine, screenToWorld, worldToScreen } from '../../canvas/Graph2DEngine';
import { useLabStore } from '../../store/useLabStore';
import type { GestureType, Point2D } from '../../types/calculus';
import { smoothStrokePoints } from '../../vision/filters';

export interface AirCursorRefState {
  cursor: Point2D | null;
  isPinching: boolean;
  isDrawing: boolean;
  drawTrigger: 'pinch' | 'index';
  pinchStrength: number;
  gesture: GestureType;
  progress: number;
}

interface Graph2DCanvasProps {
  airCursorRef: MutableRefObject<AirCursorRefState>;
  exportCanvasRef: MutableRefObject<(() => string | null) | null>;
}

/**
 * 主 2D 数学坐标空间（60 FPS rAF 渲染，支持鼠标/触控与空中手势统一交互）
 */
export function Graph2DCanvas({ airCursorRef, exportCanvasRef }: Graph2DCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Graph2DEngine>(new Graph2DEngine());
  const dragStateRef = useRef<{
    kind: 'none' | 'pan' | 'draw' | 'tangent' | 'boundA' | 'boundB' | 'taylorCenter';
    startPx: Point2D;
    startViewport: { xMin: number; xMax: number; yMin: number; yMax: number };
    stroke: Point2D[];
  }>({
    kind: 'none',
    startPx: { x: 0, y: 0 },
    startViewport: { xMin: -6.5, xMax: 6.5, yMin: -4.2, yMax: 4.2 },
    stroke: [],
  });
  // 移动端双指捏合缩放与双指平移跟踪
  const pointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchStateRef = useRef<{
    dist: number;
    midPx: Point2D;
    viewport: { xMin: number; xMax: number; yMin: number; yMax: number };
  } | null>(null);
  const airDrawingRef = useRef<{
    active: boolean;
    mode: 'none' | 'draw' | 'tangent' | 'boundA' | 'boundB' | 'taylorCenter';
    stroke: Point2D[];
    lastActiveMs: number;
  }>({
    active: false,
    mode: 'none',
    stroke: [],
    lastActiveMs: 0,
  });

  useEffect(() => {
    exportCanvasRef.current = () => {
      const c = canvasRef.current;
      if (!c) return null;
      return c.toDataURL('image/png');
    };
    return () => {
      exportCanvasRef.current = null;
    };
  }, [exportCanvasRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let fpsTimer = lastTime;
    let frameCount = 0;
    let animDir = -1;
    let riemannAccum = 0;
    let taylorAccum = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const loop = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      frameCount++;
      if (now - fpsTimer >= 500) {
        const measured = Math.round((frameCount * 1000) / (now - fpsTimer));
        useLabStore.getState().setFps(measured);
        frameCount = 0;
        fpsTimer = now;
      }

      const store = useLabStore.getState();
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;

      // 自动动画推进：割线趋近于切线
      if (store.mode === 'derivative' && store.isTangentAnimating && !store.isPaused) {
        let nextDx = store.secantDx + animDir * dtSec * 0.65;
        if (nextDx <= 0.015) {
          nextDx = 0.015;
          animDir = 1;
          store.setTangentAnimating(false);
        } else if (nextDx >= 2.2) {
          nextDx = 2.2;
          animDir = -1;
        }
        store.setSecantDx(nextDx);
      }

      // 自动动画推进：黎曼和无限细分
      if (store.mode === 'riemann' && store.isRiemannAnimating && !store.isPaused) {
        riemannAccum += dtSec;
        if (riemannAccum >= 0.14) {
          riemannAccum = 0;
          const n = store.riemannN;
          const step = n < 20 ? 1 : n < 80 ? 4 : n < 300 ? 16 : n < 1500 ? 80 : 400;
          const nextN = n + step;
          if (nextN >= 10000) {
            store.setRiemannN(10000);
            store.setRiemannAnimating(false);
          } else {
            store.setRiemannN(nextN);
          }
        }
      }

      // 自动动画推进：泰勒展开逐阶逼近（每 0.75s 递增一阶，到 10 阶自动停止）
      if (store.mode === 'taylor' && store.isTaylorAnimating && !store.isPaused) {
        taylorAccum += dtSec;
        if (taylorAccum >= 0.75) {
          taylorAccum = 0;
          if (store.taylorOrder >= 10) {
            store.setTaylorAnimating(false);
          } else {
            store.setTaylorOrder(store.taylorOrder + 1);
          }
        }
      } else {
        taylorAccum = 0;
      }

      // 处理空中手势落笔：支持 240ms 松笔防抖缓冲，防止短暂丢帧断笔
      const air = airCursorRef.current;
      const shouldDrawOrDrag = air.isDrawing || air.isPinching;
      const RELEASE_GRACE_MS = 240;

      if (store.mode !== 'revolution' && store.mode !== 'ftc') {
        if (air.cursor && shouldDrawOrDrag) {
          const pxAir = air.cursor.x * w;
          const pyAir = air.cursor.y * h;
          const wp = screenToWorld(pxAir, pyAir, store.viewport, w, h);
          airDrawingRef.current.lastActiveMs = now;

          if (!airDrawingRef.current.active) {
            airDrawingRef.current.active = true;
            // 当工具明确为「画笔」或在探索模式下时，空中落笔一律画函数
            if (store.toolMode === 'draw' || store.mode === 'explore' || store.mode === 'integral') {
              airDrawingRef.current.mode = 'draw';
              airDrawingRef.current.stroke = [wp];
            } else if (store.mode === 'derivative') {
              airDrawingRef.current.mode = 'tangent';
              store.setTangentX(wp.x);
            } else if (store.mode === 'taylor') {
              const px0 = worldToScreen(store.taylorCenter, 0, store.viewport, w, h).x;
              if (Math.abs(pxAir - px0) < 52) {
                airDrawingRef.current.mode = 'taylorCenter';
              } else {
                airDrawingRef.current.mode = 'draw';
                airDrawingRef.current.stroke = [wp];
              }
            } else if (store.mode === 'riemann') {
              const pa = worldToScreen(store.riemannA, 0, store.viewport, w, h);
              const pb = worldToScreen(store.riemannB, 0, store.viewport, w, h);
              const dA = Math.abs(pxAir - pa.x);
              const dB = Math.abs(pxAir - pb.x);
              if (dA < 52 || dB < 52) {
                airDrawingRef.current.mode = dA <= dB ? 'boundA' : 'boundB';
              } else {
                airDrawingRef.current.mode = 'draw';
                airDrawingRef.current.stroke = [wp];
              }
            } else {
              airDrawingRef.current.mode = 'draw';
              airDrawingRef.current.stroke = [wp];
            }
          } else if (airDrawingRef.current.mode === 'tangent') {
            store.setTangentX(Number(wp.x.toFixed(2)));
          } else if (airDrawingRef.current.mode === 'taylorCenter') {
            store.setTaylorCenter(Number(wp.x.toFixed(2)));
          } else if (airDrawingRef.current.mode === 'boundA') {
            store.setRiemannBounds(Number(wp.x.toFixed(2)), store.riemannB);
          } else if (airDrawingRef.current.mode === 'boundB') {
            store.setRiemannBounds(store.riemannA, Number(wp.x.toFixed(2)));
          } else if (airDrawingRef.current.mode === 'draw') {
            const arr = airDrawingRef.current.stroke;
            const prev = arr[arr.length - 1];
            if (!prev || Math.hypot(wp.x - prev.x, wp.y - prev.y) > (store.viewport.xMax - store.viewport.xMin) * 0.006) {
              arr.push(wp);
            }
          }
        } else if (airDrawingRef.current.active && now - airDrawingRef.current.lastActiveMs >= RELEASE_GRACE_MS) {
          const prevMode = airDrawingRef.current.mode;
          const finished = smoothStrokePoints(airDrawingRef.current.stroke, 5);
          airDrawingRef.current.active = false;
          airDrawingRef.current.mode = 'none';
          airDrawingRef.current.stroke = [];
          if (prevMode === 'draw') {
            if (finished.length >= 4) {
              void store.commitStrokeAndFit(finished);
            } else if (finished.length >= 2) {
              store.showToast('轨迹太短，请再画长一点再松开拟合');
            }
          }
        }
      } else if (airDrawingRef.current.active) {
        airDrawingRef.current.active = false;
        airDrawingRef.current.mode = 'none';
        airDrawingRef.current.stroke = [];
      }

      const activeStroke =
        airDrawingRef.current.active && airDrawingRef.current.mode === 'draw'
          ? airDrawingRef.current.stroke
          : dragStateRef.current.kind === 'draw'
            ? dragStateRef.current.stroke
            : store.currentStroke;

      engineRef.current.render(
        ctx,
        w,
        h,
        {
          viewport: store.viewport,
          mode: store.mode,
          functions: store.functions,
          activeFunctionId: store.activeFunctionId,
          currentStroke: activeStroke,
          lastRawStroke: store.lastRawStroke,
          showRawStrokeOverlay: store.showRawStrokeOverlay,
          tangentX: store.tangentX,
          secantDx: store.secantDx,
          showDerivativeTrace: store.showDerivativeTrace,
          showTangentOverlay: store.showTangentOverlay,
          showHigherDerivativesOnGraph: store.showHigherDerivativesOnGraph,
          selectedDerivativeOrders: store.selectedDerivativeOrders,
          derivativeSubView: store.derivativeSubView,
          higherDerivatives: store.higherDerivatives,
          hiddenDerivativeOrders: store.hiddenDerivativeOrders,
          focusedDerivativeOrder: store.focusedDerivativeOrder,
          showTaylorOnGraph: store.showTaylorOnGraph,
          taylorCurves: store.taylorCurves,
          focusedTaylorOrder: store.focusedTaylorOrder,
          taylorCenter: store.taylorCenter,
          taylorResult: store.taylorResult,
          taylorPrevResult: store.taylorPrevResult,
          showTaylorErrorBand: store.showTaylorErrorBand,
          showTaylorPrevOrder: store.showTaylorPrevOrder,
          integralConstantC: store.integralConstantC,
          showAntiderivativeFamily: store.showAntiderivativeFamily,
          riemannA: store.riemannA,
          riemannB: store.riemannB,
          riemannResult: store.riemannResult,
          airCursor: air.cursor,
          airCursorPinching: air.isPinching,
          airCursorDrawing: airDrawingRef.current.active && airDrawingRef.current.mode === 'draw',
          airDrawTrigger: air.drawTrigger,
          airPinchStrength: air.pinchStrength,
          airGesture: air.gesture,
          airProgress: air.progress,
        },
        dtSec,
      );

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [airCursorRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const store = useLabStore.getState();
    const vp = store.viewport;
    const w = rect.width;
    const h = rect.height;

    // 记录活跃指针；双指同时按下时切换为触控捏合缩放+平移
    pointersRef.current.set(e.pointerId, { x: px, y: py });
    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchStateRef.current = {
        dist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
        midPx: { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 },
        viewport: { ...vp },
      };
      dragStateRef.current.kind = 'none';
      dragStateRef.current.stroke = [];
      return;
    }
    if (pointersRef.current.size > 2) return;

    // 优先检测是否点击在黎曼和上下限手柄 a / b 上
    if (store.mode === 'riemann') {
      const pa = worldToScreen(store.riemannA, 0, vp, w, h);
      const pb = worldToScreen(store.riemannB, 0, vp, w, h);
      if (Math.hypot(px - pa.x, py - pa.y) < 18) {
        dragStateRef.current.kind = 'boundA';
        return;
      }
      if (Math.hypot(px - pb.x, py - pb.y) < 18) {
        dragStateRef.current.kind = 'boundB';
        return;
      }
    }

    // 泰勒图层开启时：点击展开中心竖线或手柄附近可直接左右拖动 x0
    if (store.showTaylorOnGraph && e.button === 0 && store.toolMode !== 'draw') {
      const px0 = worldToScreen(store.taylorCenter, 0, vp, w, h).x;
      if (Math.abs(px - px0) < 22) {
        dragStateRef.current.kind = 'taylorCenter';
        return;
      }
    }

    // 切线 / 高阶导数探针模式点击画布可直接拖动探针 x
    if (
      (store.mode === 'derivative' || store.showHigherDerivativesOnGraph || store.showTangentOverlay) &&
      (store.toolMode === 'tangent' || store.toolMode === 'pan')
    ) {
      const wp = screenToWorld(px, py, vp, w, h);
      if (e.button === 0 && !e.altKey) {
        const curPt = worldToScreen(store.tangentX, 0, vp, w, h);
        const hitRadius = store.derivativeSubView === 'higher' ? 22 : 26;
        if (
          (store.toolMode === 'tangent' || store.showHigherDerivativesOnGraph || store.showTangentOverlay) &&
          Math.abs(px - curPt.x) < hitRadius
        ) {
          dragStateRef.current.kind = 'tangent';
          return;
        }
      }
      void wp;
    }

    // 绘制模式（右键始终平移）
    if (store.toolMode === 'draw' && e.button === 0) {
      const wp = screenToWorld(px, py, vp, w, h);
      dragStateRef.current = {
        kind: 'draw',
        startPx: { x: px, y: py },
        startViewport: { ...vp },
        stroke: [wp],
      };
      return;
    }

    // 默认拖拽平移视窗
    dragStateRef.current = {
      kind: 'pan',
      startPx: { x: px, y: py },
      startViewport: { ...vp },
      stroke: [],
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const w = rect.width;
    const h = rect.height;
    const store = useLabStore.getState();

    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: px, y: py });
    }

    // 处理双指捏合缩放与同步平移
    if (pointersRef.current.size === 2 && pinchStateRef.current) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const curDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const curMid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
      const init = pinchStateRef.current;
      const scale = Math.max(0.15, Math.min(6, init.dist / curDist));
      const sv = init.viewport;
      const spanX = sv.xMax - sv.xMin;
      const spanY = sv.yMax - sv.yMin;
      const anchorWorld = screenToWorld(init.midPx.x, init.midPx.y, sv, w, h);
      const newSpanX = Math.max(0.5, Math.min(400, spanX * scale));
      const newSpanY = Math.max(0.4, Math.min(300, spanY * scale));
      const rx = curMid.x / Math.max(1, w);
      const ry = curMid.y / Math.max(1, h);
      store.setViewport({
        xMin: anchorWorld.x - rx * newSpanX,
        xMax: anchorWorld.x + (1 - rx) * newSpanX,
        yMax: anchorWorld.y + ry * newSpanY,
        yMin: anchorWorld.y - (1 - ry) * newSpanY,
      });
      return;
    }

    const ds = dragStateRef.current;
    if (ds.kind === 'none') return;

    if (ds.kind === 'draw') {
      const wp = screenToWorld(px, py, store.viewport, w, h);
      const prev = ds.stroke[ds.stroke.length - 1];
      if (!prev || Math.hypot(wp.x - prev.x, wp.y - prev.y) > (store.viewport.xMax - store.viewport.xMin) * 0.004) {
        ds.stroke.push(wp);
      }
      return;
    }

    if (ds.kind === 'tangent') {
      const wp = screenToWorld(px, py, store.viewport, w, h);
      store.setTangentX(wp.x);
      return;
    }

    if (ds.kind === 'taylorCenter') {
      const wp = screenToWorld(px, py, store.viewport, w, h);
      store.setTaylorCenter(Number(wp.x.toFixed(2)));
      return;
    }

    if (ds.kind === 'boundA') {
      const wp = screenToWorld(px, py, store.viewport, w, h);
      store.setRiemannBounds(Number(wp.x.toFixed(2)), store.riemannB);
      return;
    }

    if (ds.kind === 'boundB') {
      const wp = screenToWorld(px, py, store.viewport, w, h);
      store.setRiemannBounds(store.riemannA, Number(wp.x.toFixed(2)));
      return;
    }

    if (ds.kind === 'pan') {
      const sv = ds.startViewport;
      const dxWorld = ((px - ds.startPx.x) / Math.max(1, w)) * (sv.xMax - sv.xMin);
      const dyWorld = ((py - ds.startPx.y) / Math.max(1, h)) * (sv.yMax - sv.yMin);
      store.setViewport({
        xMin: sv.xMin - dxWorld,
        xMax: sv.xMax - dxWorld,
        yMin: sv.yMin + dyWorld,
        yMax: sv.yMax + dyWorld,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    const ds = dragStateRef.current;
    if (ds.kind === 'draw' && ds.stroke.length >= 4) {
      const smoothed = smoothStrokePoints(ds.stroke, 3);
      void useLabStore.getState().commitStrokeAndFit(smoothed);
    }
    dragStateRef.current.kind = 'none';
    dragStateRef.current.stroke = [];
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const store = useLabStore.getState();
    const wp = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, store.viewport, rect.width, rect.height);
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    store.zoomViewport(factor, wp.x, wp.y);
  };

  const toolMode = useLabStore((s) => s.toolMode);

  return (
    <canvas
      ref={canvasRef}
      data-testid="graph-2d-canvas"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      className={`h-full w-full block touch-none ${
        toolMode === 'draw' ? 'cursor-crosshair' : toolMode === 'tangent' ? 'cursor-ew-resize' : 'cursor-grab active:cursor-grabbing'
      }`}
    />
  );
}
