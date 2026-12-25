import { useEffect, useMemo, useRef } from 'react';
import { screenToWorld, worldToScreen } from '../../canvas/Graph2DEngine';
import { buildFTCTable } from '../../math/ftc';
import { formatNumber } from '../../math/symbolic';
import { useLabStore } from '../../store/useLabStore';
import { MathTex } from '../common/MathTex';

/**
 * 微积分基本定理（FTC）双联交互视图：
 * 左侧：原函数 f(t) 与累计正负面积区域 ∫_a^x f(t)dt
 * 右侧：实时生成的面积累积函数 F(x) 及其在 x 处的切线斜率 F'(x) = f(x)
 */
export function FTCViewport() {
  const functions = useLabStore((s) => s.functions);
  const activeFunctionId = useLabStore((s) => s.activeFunctionId);
  const ftcA = useLabStore((s) => s.ftcA);
  const ftcX = useLabStore((s) => s.ftcX);
  const setFtcX = useLabStore((s) => s.setFtcX);
  const setFtcA = useLabStore((s) => s.setFtcA);
  const viewport = useLabStore((s) => s.viewport);
  const leftPanelOpen = useLabStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useLabStore((s) => s.rightPanelOpen);

  const activeFn = functions.find((f) => f.id === activeFunctionId && f.role !== 'spline') ?? functions[0];
  const expr = activeFn?.expression ?? 'x^2';

  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef<'none' | 'x' | 'a'>('none');

  const xMin = Math.max(-10, Math.min(-3, viewport.xMin));
  const xMax = Math.min(10, Math.max(4, viewport.xMax));

  const ftcTable = useMemo(() => buildFTCTable(expr, ftcA, xMin, xMax, 240), [expr, ftcA, xMin, xMax]);

  const currentFx = ftcTable.evaluateF(ftcX);
  const currentIntegral = ftcTable.evaluateIntegral(ftcX);

  useEffect(() => {
    const drawSide = (canvas: HTMLCanvasElement | null, side: 'left' | 'right') => {
      if (!canvas || !canvas.parentElement) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const rect = canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const w = rect.width;
      const h = rect.height;

      // 自适应纵向范围
      const sampleVals = ftcTable.points
        .map((p) => (side === 'left' ? ftcTable.evaluateF(p.x) : p.y))
        .filter((v) => Number.isFinite(v) && Math.abs(v) < 60);
      const vMin = sampleVals.length ? Math.min(-1.5, Math.min(...sampleVals)) : -4;
      const vMax = sampleVals.length ? Math.max(1.5, Math.max(...sampleVals)) : 4;
      const pad = (vMax - vMin) * 0.14;
      const vp = { xMin, xMax, yMin: vMin - pad, yMax: vMax + pad };

      // 背景
      ctx.fillStyle = '#06090f';
      ctx.fillRect(0, 0, w, h);

      // 网格
      ctx.strokeStyle = 'rgba(148,163,184,0.08)';
      ctx.lineWidth = 1;
      for (let x = Math.ceil(vp.xMin); x <= vp.xMax; x++) {
        const px = worldToScreen(x, 0, vp, w, h).x;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
        ctx.stroke();
      }
      const yStep = Math.max(1, Math.ceil((vp.yMax - vp.yMin) / 7));
      for (let y = Math.ceil(vp.yMin / yStep) * yStep; y <= vp.yMax; y += yStep) {
        const py = worldToScreen(0, y, vp, w, h).y;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
        ctx.stroke();
      }

      // 坐标轴
      const origin = worldToScreen(0, 0, vp, w, h);
      ctx.strokeStyle = 'rgba(226,232,240,0.42)';
      ctx.lineWidth = 1.3;
      if (origin.y >= 0 && origin.y <= h) {
        ctx.beginPath();
        ctx.moveTo(0, origin.y);
        ctx.lineTo(w, origin.y);
        ctx.stroke();
      }
      if (origin.x >= 0 && origin.x <= w) {
        ctx.beginPath();
        ctx.moveTo(origin.x, 0);
        ctx.lineTo(origin.x, h);
        ctx.stroke();
      }

      if (side === 'left') {
        // 填充累计面积区域（区分正负贡献）
        const lo = Math.min(ftcA, ftcX);
        const hi = Math.max(ftcA, ftcX);
        const segs = 120;
        const dx = (hi - lo) / segs;
        for (let i = 0; i < segs; i++) {
          const t0 = lo + i * dx;
          const t1 = lo + (i + 1) * dx;
          const y = ftcTable.evaluateF((t0 + t1) * 0.5);
          if (!Number.isFinite(y)) continue;
          const p0 = worldToScreen(t0, y, vp, w, h);
          const p1 = worldToScreen(t1, 0, vp, w, h);
          const topY = Math.min(p0.y, origin.y);
          ctx.fillStyle = y >= 0 ? 'rgba(56,189,248,0.28)' : 'rgba(251,113,133,0.3)';
          ctx.fillRect(p0.x, topY, Math.max(1, p1.x - p0.x + 0.5), Math.abs(p0.y - origin.y));
        }

        // 原函数 f(t)
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        let started = false;
        for (const p of ftcTable.points) {
          const y = ftcTable.evaluateF(p.x);
          if (!Number.isFinite(y) || Math.abs(y) > 80) {
            started = false;
            continue;
          }
          const sp = worldToScreen(p.x, y, vp, w, h);
          if (!started) {
            ctx.moveTo(sp.x, sp.y);
            started = true;
          } else {
            ctx.lineTo(sp.x, sp.y);
          }
        }
        ctx.stroke();
        ctx.restore();

        // 下限 a 与上限 x 标线
        const pa = worldToScreen(ftcA, 0, vp, w, h);
        const px = worldToScreen(ftcX, Number.isFinite(currentFx) ? currentFx : 0, vp, w, h);
        ctx.strokeStyle = 'rgba(148,163,184,0.6)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pa.x, 0);
        ctx.lineTo(pa.x, h);
        ctx.stroke();
        ctx.strokeStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(px.x, 0);
        ctx.lineTo(px.x, h);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(px.x, px.y, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 右侧：面积累积函数 F(x) 虚线背景 + 已生成实线部分
        ctx.save();
        ctx.strokeStyle = 'rgba(245,158,11,0.22)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        let started = false;
        for (const p of ftcTable.points) {
          if (!Number.isFinite(p.y)) {
            started = false;
            continue;
          }
          const sp = worldToScreen(p.x, p.y, vp, w, h);
          if (!started) {
            ctx.moveTo(sp.x, sp.y);
            started = true;
          } else {
            ctx.lineTo(sp.x, sp.y);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // 从 a 到 x 的累积曲线高亮
        const lo = Math.min(ftcA, ftcX);
        const hi = Math.max(ftcA, ftcX);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.8;
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        started = false;
        for (const p of ftcTable.points) {
          if (p.x < lo || p.x > hi || !Number.isFinite(p.y)) continue;
          const sp = worldToScreen(p.x, p.y, vp, w, h);
          if (!started) {
            ctx.moveTo(sp.x, sp.y);
            started = true;
          } else {
            ctx.lineTo(sp.x, sp.y);
          }
        }
        ctx.stroke();
        ctx.shadowBlur = 0;

        // 切线：斜率精确等于 f(x)！
        if (Number.isFinite(currentIntegral) && Number.isFinite(currentFx)) {
          const span = (vp.xMax - vp.xMin) * 0.22;
          const ta = worldToScreen(ftcX - span, currentIntegral - currentFx * span, vp, w, h);
          const tb = worldToScreen(ftcX + span, currentIntegral + currentFx * span, vp, w, h);
          ctx.strokeStyle = '#a855f7';
          ctx.lineWidth = 2.2;
          ctx.shadowColor = '#a855f7';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(ta.x, ta.y);
          ctx.lineTo(tb.x, tb.y);
          ctx.stroke();
          ctx.shadowBlur = 0;

          const curPt = worldToScreen(ftcX, currentIntegral, vp, w, h);
          ctx.beginPath();
          ctx.arc(curPt.x, curPt.y, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = '#05070b';
          ctx.fill();
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        ctx.restore();
      }
    };

    drawSide(leftCanvasRef.current, 'left');
    drawSide(rightCanvasRef.current, 'right');
  }, [ftcTable, ftcA, ftcX, currentFx, currentIntegral, xMin, xMax]);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>, isDown: boolean) => {
    const c = e.currentTarget;
    const rect = c.getBoundingClientRect();
    if (isDown) {
      draggingRef.current = e.shiftKey ? 'a' : 'x';
      c.setPointerCapture(e.pointerId);
    }
    if (draggingRef.current === 'none') return;
    const wp = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, { xMin, xMax, yMin: -1, yMax: 1 }, rect.width, rect.height);
    const clamped = Math.max(xMin, Math.min(xMax, Number(wp.x.toFixed(2))));
    if (draggingRef.current === 'a') setFtcA(clamped);
    else setFtcX(clamped);
  };

  return (
    <div
      className={`flex h-full w-full flex-col gap-2.5 px-2.5 pt-[calc(3.5rem+env(safe-area-inset-top))] pb-[calc(4.75rem+env(safe-area-inset-bottom))] transition-all duration-200 lg:gap-3 lg:pt-16 lg:pb-20 ${
        leftPanelOpen ? 'lg:pl-[19.5rem]' : 'lg:pl-4'
      } ${rightPanelOpen ? 'lg:pr-[21.5rem]' : 'lg:pr-4'}`}
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2">
        {/* 左图：累计积分区域 */}
        <div className="cv-glass relative flex flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
              <span className="font-medium text-slate-200">被积函数与累计面积</span>
            </div>
            <MathTex tex={`f(t) = ${activeFn?.latex ?? 't^2'}`} className="text-sky-300" />
          </div>
          <div className="relative min-h-0 flex-1">
            <canvas
              ref={leftCanvasRef}
              onPointerDown={(e) => handlePointer(e, true)}
              onPointerMove={(e) => handlePointer(e, false)}
              onPointerUp={() => (draggingRef.current = 'none')}
              className="h-full w-full cursor-ew-resize block"
            />
          </div>
        </div>

        {/* 右图：面积累积函数 F(x) 与切线斜率 F'(x)=f(x) */}
        <div className="cv-glass relative flex flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]" />
              <span className="font-medium text-slate-200">面积累积函数与切线斜率</span>
            </div>
            <MathTex tex={`F(x) = \\int_{${formatNumber(ftcA, 2)}}^{x} f(t)\\,dt`} className="text-amber-300" />
          </div>
          <div className="relative min-h-0 flex-1">
            <canvas
              ref={rightCanvasRef}
              onPointerDown={(e) => handlePointer(e, true)}
              onPointerMove={(e) => handlePointer(e, false)}
              onPointerUp={() => (draggingRef.current = 'none')}
              className="h-full w-full cursor-ew-resize block"
            />
          </div>
        </div>
      </div>

      {/* 同步验证栏 */}
      <div className="cv-glass flex flex-col gap-2 rounded-2xl px-3.5 py-2.5 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-3">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <span className="shrink-0 text-slate-400">上限 x：</span>
          <input
            type="range"
            min={xMin}
            max={xMax}
            step={0.05}
            value={ftcX}
            onChange={(e) => setFtcX(Number(e.target.value))}
            className="cv-slider cv-slider-amber min-w-0 flex-1 sm:w-44"
          />
          <span className="w-11 shrink-0 text-right font-mono text-amber-300">{formatNumber(ftcX, 2)}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:gap-6 sm:text-xs">
          <div className="whitespace-nowrap">
            <span className="text-slate-400">累计积分 </span>
            <span className="font-mono text-amber-300">F({formatNumber(ftcX, 2)})={formatNumber(currentIntegral, 4)}</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1">
            <MathTex tex={`F'(${formatNumber(ftcX, 2)}) = f(${formatNumber(ftcX, 2)}) = ${formatNumber(currentFx, 4)}`} className="text-purple-200" />
          </div>
        </div>
      </div>
    </div>
  );
}
