import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronUp, PanelLeftOpen } from 'lucide-react';
import { useLabStore } from '../../store/useLabStore';
import { MathTex } from '../common/MathTex';
import type { MathFunctionItem } from '../../types/calculus';

/**
 * 获取曲线角色短标签
 */
function getRoleBadge(fn: MathFunctionItem): string {
  switch (fn.role) {
    case 'derivative':
      return '导';
    case 'integral':
      return fn.isElementary === false ? '数积' : '积';
    case 'fitted':
      return '拟';
    case 'spline':
      return '样条';
    default:
      return '原';
  }
}

/**
 * 2D 坐标系左上角曲线颜色图例：
 * 当左侧函数面板收起且存在可见函数时自动显示，清晰标识每条发光曲线颜色对应的函数表达式
 */
export function CurveLegend() {
  const mode = useLabStore((s) => s.mode);
  const leftPanelOpen = useLabStore((s) => s.leftPanelOpen);
  const functions = useLabStore((s) => s.functions);
  const activeFunctionId = useLabStore((s) => s.activeFunctionId);
  const setActiveFunctionId = useLabStore((s) => s.setActiveFunctionId);
  const setLeftPanelOpen = useLabStore((s) => s.setLeftPanelOpen);

  // 高阶导数与泰勒模式跨模式图层图例联动
  const showHigherDerivativesOnGraph = useLabStore((s) => s.showHigherDerivativesOnGraph);
  const selectedDerivativeOrders = useLabStore((s) => s.selectedDerivativeOrders);
  const higherDerivatives = useLabStore((s) => s.higherDerivatives);
  const hiddenDerivativeOrders = useLabStore((s) => s.hiddenDerivativeOrders);
  const focusedDerivativeOrder = useLabStore((s) => s.focusedDerivativeOrder);
  const setFocusedDerivativeOrder = useLabStore((s) => s.setFocusedDerivativeOrder);
  const showTaylorOnGraph = useLabStore((s) => s.showTaylorOnGraph);
  const taylorCurves = useLabStore((s) => s.taylorCurves);
  const focusedTaylorOrder = useLabStore((s) => s.focusedTaylorOrder);
  const setFocusedTaylorOrder = useLabStore((s) => s.setFocusedTaylorOrder);
  const taylorPrevResult = useLabStore((s) => s.taylorPrevResult);
  const showTaylorPrevOrder = useLabStore((s) => s.showTaylorPrevOrder);

  const [collapsed, setCollapsed] = useState(false);

  const is2DMode =
    mode === 'explore' || mode === 'derivative' || mode === 'taylor' || mode === 'integral' || mode === 'riemann';
  const visibleFunctions = functions.filter(
    (fn) =>
      fn.visible &&
      (fn.latex?.trim() || fn.expression?.trim()) &&
      !(showHigherDerivativesOnGraph && fn.role === 'derivative'),
  );

  interface LegendEntry {
    id: string;
    color: string;
    tex: string;
    badge: string;
    isActive: boolean;
    dimmed?: boolean;
    onClick: () => void;
    title: string;
  }

  const entries: LegendEntry[] = visibleFunctions.map((fn) => ({
    id: fn.id,
    color: fn.color,
    tex: fn.latex?.trim() ? `${fn.label} = ${fn.latex}` : `${fn.label} = ${fn.expression}`,
    badge: getRoleBadge(fn),
    isActive: fn.id === activeFunctionId,
    onClick: () => setActiveFunctionId(fn.id),
    title: `点击选中 ${fn.label}`,
  }));

  if (showHigherDerivativesOnGraph && selectedDerivativeOrders.length > 0) {
    for (const item of higherDerivatives) {
      if (!selectedDerivativeOrders.includes(item.order)) continue;
      if (item.error || !item.expression.trim()) continue;
      if (hiddenDerivativeOrders.includes(item.order)) continue;
      const isFocused = focusedDerivativeOrder === item.order;
      entries.push({
        id: `higher-${item.order}`,
        color: item.color,
        tex: `${item.label} = ${item.latex}`,
        badge: `${item.order}阶`,
        isActive: isFocused,
        dimmed: focusedDerivativeOrder !== null && !isFocused,
        onClick: () => setFocusedDerivativeOrder(item.order),
        title: `点击${isFocused ? '取消聚焦' : '聚焦'} ${item.order} 阶导数`,
      });
    }
  }

  if (showTaylorOnGraph && taylorCurves.length > 0) {
    const validCurves = taylorCurves.filter((c) => c.result.isValidAtCenter);
    for (const curve of validCurves) {
      const isFocused = focusedTaylorOrder === curve.order;
      entries.push({
        id: `taylor-${curve.order}`,
        color: curve.color,
        tex: `T_{${curve.order}}(x) = ${curve.result.polynomialLatex}`,
        badge: validCurves.length > 1 ? `T${curve.order}` : '泰勒',
        isActive: isFocused,
        dimmed: focusedTaylorOrder !== null && validCurves.length > 1 && !isFocused,
        onClick: () => setFocusedTaylorOrder(curve.order),
        title: `点击${isFocused ? '取消聚焦' : '聚焦'} ${curve.order} 阶泰勒多项式`,
      });
    }
    if (validCurves.length === 1 && showTaylorPrevOrder && taylorPrevResult?.isValidAtCenter) {
      entries.push({
        id: `taylor-prev-${taylorPrevResult.order}`,
        color: '#94a3b8',
        tex: `T_{${taylorPrevResult.order}}(x)`,
        badge: '对比',
        isActive: false,
        dimmed: true,
        onClick: () => {},
        title: `上一阶 ${taylorPrevResult.order} 阶对比虚线`,
      });
    }
  }

  const shouldShow = is2DMode && !leftPanelOpen && entries.length > 0;

  return (
    <AnimatePresence>
      {shouldShow && (
        <motion.div
          key="curve-legend"
          initial={{ opacity: 0, x: -12, y: -4 }}
          animate={{ opacity: 1, x: 0, y: 0 }}
          exit={{ opacity: 0, x: -12, y: -4 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          data-testid="curve-legend"
          className="fixed top-[calc(3.65rem+env(safe-area-inset-top))] left-2.5 z-20 lg:top-[4.75rem] lg:left-4"
        >
          {collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              data-testid="curve-legend-toggle"
              className="cv-glass flex items-center gap-2 rounded-full border border-white/12 px-3 py-1.5 text-[11px] text-slate-200 transition hover:border-sky-400/40 hover:text-white"
              title="展开曲线颜色图例"
            >
              <span className="flex items-center -space-x-1">
                {entries.slice(0, 4).map((entry) => (
                  <span
                    key={entry.id}
                    className="h-2.5 w-2.5 rounded-full border border-black/50"
                    style={{
                      backgroundColor: entry.color,
                      boxShadow: `0 0 6px ${entry.color}`,
                    }}
                  />
                ))}
              </span>
              <span className="font-medium">图例 ({entries.length})</span>
            </button>
          ) : (
            <div className="cv-glass flex max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-white/12 sm:max-w-[290px]">
              {/* 图例顶部栏 */}
              <div className="flex items-center justify-between gap-2 border-b border-white/8 px-2.5 py-1.5 text-[10px]">
                <span className="font-medium tracking-wide text-slate-300">
                  曲线图例 · {entries.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setLeftPanelOpen(true)}
                    data-testid="curve-legend-edit"
                    className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-sky-300 transition hover:bg-sky-500/15 hover:text-sky-200"
                    title="打开函数面板编辑"
                  >
                    <PanelLeftOpen className="h-3 w-3" />
                    <span>编辑</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollapsed(true)}
                    data-testid="curve-legend-toggle"
                    className="rounded-md p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                    title="折叠图例"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* 颜色与函数对应列表 */}
              <div className="cv-scroll flex max-h-[34dvh] flex-col gap-1 overflow-y-auto p-1.5">
                {entries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={entry.onClick}
                    data-testid="curve-legend-item"
                    className={`group flex w-full items-center gap-2 rounded-xl px-2 py-1 text-left transition ${
                      entry.isActive
                        ? 'bg-sky-500/14 ring-1 ring-sky-400/35'
                        : 'hover:bg-white/[0.06]'
                    } ${entry.dimmed ? 'opacity-50' : ''}`}
                    title={entry.title}
                  >
                    {/* 发光色标 */}
                    <span
                      className="h-3.5 w-1 shrink-0 rounded-full"
                      style={{
                        backgroundColor: entry.color,
                        boxShadow: `0 0 8px ${entry.color}`,
                      }}
                    />

                    {/* 公式文本 */}
                    <div className="cv-no-scrollbar min-w-0 flex-1 overflow-x-auto text-[11px] leading-tight text-slate-100">
                      <MathTex tex={entry.tex} />
                    </div>

                    {/* 角色微标签 */}
                    <span
                      className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 text-[9px] text-slate-300"
                      style={{ borderLeft: `2px solid ${entry.color}` }}
                    >
                      {entry.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
