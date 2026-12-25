import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CheckCircle2, ChevronDown, Eye, EyeOff, Sparkles, AlertTriangle, X } from 'lucide-react';
import { useLabStore } from '../../store/useLabStore';
import { useResizablePanel } from '../../hooks/useResizablePanel';
import { MathExpressionInput } from '../common/MathExpressionInput';
import { MathTex } from '../common/MathTex';
import { compileExpression } from '../../math/expression';
import { HIGHER_DERIVATIVE_COLORS } from '../../math/derivative';
import { formatNumber } from '../../math/symbolic';
import { TAYLOR_ORDER_COLORS } from '../../math/taylor';

/**
 * 跨模式「同图显示」单行胶囊开关条：自由组合原函数、自选导数阶、自选泰勒阶与切线
 */
function OverlayToggleBar() {
  const functions = useLabStore((s) => s.functions);
  const activeFunctionId = useLabStore((s) => s.activeFunctionId);
  const toggleFunctionVisible = useLabStore((s) => s.toggleFunctionVisible);
  const showHigher = useLabStore((s) => s.showHigherDerivativesOnGraph);
  const selectedDerivOrders = useLabStore((s) => s.selectedDerivativeOrders);
  const setShowHigher = useLabStore((s) => s.setShowHigherDerivativesOnGraph);
  const showTaylor = useLabStore((s) => s.showTaylorOnGraph);
  const selectedTaylorOrders = useLabStore((s) => s.selectedTaylorOrders);
  const setShowTaylor = useLabStore((s) => s.setShowTaylorOnGraph);
  const showTangent = useLabStore((s) => s.showTangentOverlay);
  const setShowTangent = useLabStore((s) => s.setShowTangentOverlay);
  const clearOverlayLayers = useLabStore((s) => s.clearOverlayLayers);

  const activeFn = functions.find((f) => f.id === activeFunctionId) ?? functions[0];
  const primaryVisible = Boolean(activeFn?.visible);
  const hasAnyOverlay = showHigher || showTaylor || showTangent;

  return (
    <div
      data-testid="overlay-toggle-bar"
      className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-black/25 p-1.5 text-[10px]"
    >
      <span className="px-1 text-[9px] text-slate-500">同图</span>
      <button
        type="button"
        data-testid="overlay-toggle-primary"
        disabled={!activeFn}
        onClick={() => activeFn && toggleFunctionVisible(activeFn.id)}
        className={`rounded-full border px-2 py-0.5 font-medium transition disabled:opacity-35 ${
          primaryVisible
            ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
        }`}
      >
        原函数
      </button>
      <button
        type="button"
        data-testid="overlay-toggle-deriv"
        onClick={() => setShowHigher(!showHigher)}
        className={`rounded-full border px-2 py-0.5 font-medium transition ${
          showHigher
            ? 'border-purple-400/55 bg-purple-500/22 text-purple-100'
            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
        }`}
      >
        导数{selectedDerivOrders.length > 0 ? ` (${selectedDerivOrders.length})` : ''}
      </button>
      <button
        type="button"
        data-testid="overlay-toggle-taylor"
        onClick={() => setShowTaylor(!showTaylor)}
        className={`rounded-full border px-2 py-0.5 font-medium transition ${
          showTaylor
            ? 'border-teal-400/55 bg-teal-500/22 text-teal-100'
            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
        }`}
      >
        泰勒{selectedTaylorOrders.length > 0 ? ` (${selectedTaylorOrders.length})` : ''}
      </button>
      <button
        type="button"
        data-testid="overlay-toggle-tangent"
        onClick={() => setShowTangent(!showTangent)}
        className={`rounded-full border px-2 py-0.5 font-medium transition ${
          showTangent
            ? 'border-amber-400/50 bg-amber-500/20 text-amber-100'
            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
        }`}
      >
        切线
      </button>
      {hasAnyOverlay && (
        <button
          type="button"
          data-testid="overlay-clear-all"
          onClick={clearOverlayLayers}
          className="ml-auto rounded-full p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-rose-200"
          title="关闭全部叠加图层"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

/**
 * 右侧可折叠面板：随当前实验室模式动态渲染公式、推导步骤与精准参数调节
 */
export function RightPanel() {
  const open = useLabStore((s) => s.rightPanelOpen);
  const setRightPanelOpen = useLabStore((s) => s.setRightPanelOpen);
  const mode = useLabStore((s) => s.mode);
  const functions = useLabStore((s) => s.functions);
  const activeFunctionId = useLabStore((s) => s.activeFunctionId);

  // 拟合
  const fitResult = useLabStore((s) => s.fitResult);
  const isFitting = useLabStore((s) => s.isFitting);
  const showRawStrokeOverlay = useLabStore((s) => s.showRawStrokeOverlay);
  const toggleRawStrokeOverlay = useLabStore((s) => s.toggleRawStrokeOverlay);
  const applyFitCandidate = useLabStore((s) => s.applyFitCandidate);

  // 求导
  const derivativeSubView = useLabStore((s) => s.derivativeSubView);
  const setDerivativeSubView = useLabStore((s) => s.setDerivativeSubView);
  const derivativeResult = useLabStore((s) => s.derivativeResult);
  const derivativeOrder = useLabStore((s) => s.derivativeOrder);
  const tangentX = useLabStore((s) => s.tangentX);
  const secantDx = useLabStore((s) => s.secantDx);
  const showDerivativeTrace = useLabStore((s) => s.showDerivativeTrace);
  const runDerivative = useLabStore((s) => s.runDerivative);
  const setTangentX = useLabStore((s) => s.setTangentX);
  const setSecantDx = useLabStore((s) => s.setSecantDx);
  const setShowDerivativeTrace = useLabStore((s) => s.setShowDerivativeTrace);
  const showHigherDerivativesOnGraph = useLabStore((s) => s.showHigherDerivativesOnGraph);
  const selectedDerivativeOrders = useLabStore((s) => s.selectedDerivativeOrders);
  const higherDerivatives = useLabStore((s) => s.higherDerivatives);
  const hiddenDerivativeOrders = useLabStore((s) => s.hiddenDerivativeOrders);
  const focusedDerivativeOrder = useLabStore((s) => s.focusedDerivativeOrder);
  const toggleDerivativeOrderSelection = useLabStore((s) => s.toggleDerivativeOrderSelection);
  const setSelectedDerivativeOrders = useLabStore((s) => s.setSelectedDerivativeOrders);
  const toggleDerivativeOrderVisible = useLabStore((s) => s.toggleDerivativeOrderVisible);
  const setFocusedDerivativeOrder = useLabStore((s) => s.setFocusedDerivativeOrder);

  // 泰勒展开
  const showTaylorOnGraph = useLabStore((s) => s.showTaylorOnGraph);
  const showTangentOverlay = useLabStore((s) => s.showTangentOverlay);
  const selectedTaylorOrders = useLabStore((s) => s.selectedTaylorOrders);
  const taylorCurves = useLabStore((s) => s.taylorCurves);
  const focusedTaylorOrder = useLabStore((s) => s.focusedTaylorOrder);
  const toggleTaylorOrderSelection = useLabStore((s) => s.toggleTaylorOrderSelection);
  const setSelectedTaylorOrders = useLabStore((s) => s.setSelectedTaylorOrders);
  const setFocusedTaylorOrder = useLabStore((s) => s.setFocusedTaylorOrder);
  const taylorCenter = useLabStore((s) => s.taylorCenter);
  const taylorOrder = useLabStore((s) => s.taylorOrder);
  const taylorResult = useLabStore((s) => s.taylorResult);
  const showTaylorErrorBand = useLabStore((s) => s.showTaylorErrorBand);
  const showTaylorPrevOrder = useLabStore((s) => s.showTaylorPrevOrder);
  const setTaylorCenter = useLabStore((s) => s.setTaylorCenter);
  const setShowTaylorErrorBand = useLabStore((s) => s.setShowTaylorErrorBand);
  const setShowTaylorPrevOrder = useLabStore((s) => s.setShowTaylorPrevOrder);
  const updateFunctionExpression = useLabStore((s) => s.updateFunctionExpression);
  const addFunction = useLabStore((s) => s.addFunction);

  const [taylorTermsOpen, setTaylorTermsOpen] = useState(false);

  // 不定积分
  const integralResult = useLabStore((s) => s.integralResult);
  const integralOrder = useLabStore((s) => s.integralOrder);
  const integralConstantC = useLabStore((s) => s.integralConstantC);
  const showAntiderivativeFamily = useLabStore((s) => s.showAntiderivativeFamily);
  const runIndefiniteIntegral = useLabStore((s) => s.runIndefiniteIntegral);
  const setIntegralConstantC = useLabStore((s) => s.setIntegralConstantC);
  const setShowAntiderivativeFamily = useLabStore((s) => s.setShowAntiderivativeFamily);

  // 黎曼和
  const riemannA = useLabStore((s) => s.riemannA);
  const riemannB = useLabStore((s) => s.riemannB);
  const riemannN = useLabStore((s) => s.riemannN);
  const riemannMethod = useLabStore((s) => s.riemannMethod);
  const riemannResult = useLabStore((s) => s.riemannResult);
  const setRiemannBounds = useLabStore((s) => s.setRiemannBounds);
  const setRiemannN = useLabStore((s) => s.setRiemannN);
  const setRiemannMethod = useLabStore((s) => s.setRiemannMethod);

  // 旋转体
  const revConfig = useLabStore((s) => s.revolutionConfig);
  const revResult = useLabStore((s) => s.revolutionResult);
  const updateRev = useLabStore((s) => s.updateRevolutionConfig);

  const activeFn = functions.find((f) => f.id === activeFunctionId) ?? functions[0];

  const resize = useResizablePanel({
    storageKey: 'right',
    defaultDesktopWidth: 320,
    minDesktopWidth: 260,
    maxDesktopWidth: 520,
    defaultMobileHeightRatio: 0.52,
    minMobileHeight: 180,
    closeThreshold: 140,
    edge: 'left',
    onClose: () => setRightPanelOpen(false),
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          style={resize.sizeStyle}
          data-testid="right-panel"
          className={`cv-glass fixed inset-x-2.5 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex w-auto flex-col overflow-hidden rounded-2xl lg:inset-x-auto lg:top-16 lg:bottom-20 lg:right-4 ${
            resize.isDragging ? 'select-none' : ''
          }`}
        >
          {/* 移动端抽屉顶部拖拽调整高度手柄（支持双击切三档高度、下滑收起） */}
          <div
            {...resize.mobileHandleProps}
            data-testid="right-resize-handle"
            className="flex h-7 shrink-0 cursor-ns-resize touch-none select-none flex-col items-center justify-center gap-0.5 lg:hidden"
            title="上下拖动调整高度，双击切换档位，下拉收起"
          >
            <span
              className={`h-1 rounded-full transition-all ${
                resize.isNearClose
                  ? 'w-12 bg-rose-400/85'
                  : resize.isDragging
                    ? 'w-14 bg-sky-300/90'
                    : 'w-10 bg-white/25 hover:bg-white/40'
              }`}
            />
            {resize.isNearClose && (
              <span className="text-[9px] leading-none text-rose-300">松开收起面板</span>
            )}
          </div>

          {/* 桌面端左侧内边缘左右拖拽调整宽度条（双击恢复默认宽度） */}
          <div
            {...resize.desktopHandleProps}
            data-testid="right-desktop-resize-handle"
            className="group absolute inset-y-3 left-0 z-30 hidden w-2.5 cursor-ew-resize touch-none items-center justify-center lg:flex"
            title="左右拖动调整面板宽度，双击恢复默认"
          >
            <span
              className={`h-12 w-0.5 rounded-full transition-all ${
                resize.isDragging
                  ? 'h-24 bg-sky-400/90 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                  : 'bg-white/0 group-hover:bg-sky-300/60'
              }`}
            />
          </div>
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs font-semibold text-slate-100 lg:py-2.5">
            <span>
              {mode === 'explore' && '智能识别与公式面板'}
              {mode === 'derivative' && (derivativeSubView === 'higher' ? '高阶导数阶梯可视化' : '求导解析与切线几何')}
              {mode === 'taylor' && '泰勒展开与局部逼近'}
              {mode === 'integral' && '不定积分与原函数族'}
              {mode === 'riemann' && '定积分与黎曼和'}
              {mode === 'ftc' && '微积分基本定理'}
              {mode === 'revolution' && '三维旋转体参数与对比'}
            </span>
            <button
              type="button"
              onClick={() => setRightPanelOpen(false)}
              className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
              title="收起公式面板"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="cv-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5 text-xs">
            {/* =============== 探索与拟合模式 =============== */}
            {mode === 'explore' && (
              <>
                {(showHigherDerivativesOnGraph || showTaylorOnGraph || showTangentOverlay) && <OverlayToggleBar />}
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="mb-1 text-[10px] text-slate-400">当前激活函数</div>
                  {activeFn ? (
                    <>
                      <MathTex display tex={`${activeFn.label} = ${activeFn.latex}`} className="text-sky-300" />
                      <div className="mt-2.5 flex gap-2">
                        <button
                          onClick={() => runDerivative(activeFunctionId, 1)}
                          data-testid="btn-quick-deriv"
                          className="flex-1 rounded-lg border border-purple-400/40 bg-purple-500/15 py-1.5 text-[11px] font-medium text-purple-200 hover:bg-purple-500/25 transition"
                        >
                          求导 f&apos;(x)
                        </button>
                        <button
                          onClick={() => runIndefiniteIntegral(activeFunctionId, 1)}
                          data-testid="btn-quick-int"
                          className="flex-1 rounded-lg border border-amber-400/40 bg-amber-500/15 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 transition"
                        >
                          求不定积分
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="py-2 text-[11px] leading-relaxed text-slate-400">
                      画布当前为空，请直接空中手绘、点击左侧快捷函数或输入新表达式。
                    </div>
                  )}
                </div>

                {isFitting && (
                  <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3 text-center text-sky-200">
                    正在运行多模型数值拟合...
                  </div>
                )}

                {fitResult && fitResult.bestFit && (
                  <div className="flex flex-col gap-2.5">
                    {!fitResult.isSingleValued && fitResult.singleValuedWarning && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-[10px] leading-relaxed text-amber-200">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{fitResult.singleValuedWarning}</span>
                      </div>
                    )}

                    <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/8 p-3">
                      <div className="mb-1 flex items-center justify-between text-[10px]">
                        <span className="font-medium text-cyan-200">最佳匹配：{fitResult.bestFit.name}</span>
                        <span className="font-mono text-slate-400">RMSE {formatNumber(fitResult.bestFit.rmse, 4)}</span>
                      </div>
                      <MathTex display tex={`\\tilde{f}(x) \\approx ${fitResult.bestFit.latex}`} className="text-cyan-200" />
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                        <span>拟合优度 R² = {formatNumber(fitResult.bestFit.rSquared, 4)}</span>
                        <button onClick={toggleRawStrokeOverlay} className="text-sky-300 hover:underline">
                          {showRawStrokeOverlay ? '隐藏原始轨迹' : '对比原始轨迹'}
                        </button>
                      </div>

                      {fitResult.bestFit.isSimplifiedAvailable && fitResult.bestFit.simplifiedLatex && (
                        <div className="mt-2.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 p-2">
                          <div className="mb-1 flex items-center gap-1 text-[10px] text-emerald-200">
                            <Sparkles className="h-3 w-3" />
                            <span>智能系数简化建议（误差 {formatNumber(fitResult.bestFit.simplifiedRmse ?? 0, 4)}）：</span>
                          </div>
                          <MathTex tex={`f(x) = ${fitResult.bestFit.simplifiedLatex}`} className="text-emerald-100" />
                          <button
                            onClick={() => applyFitCandidate(fitResult.bestFit!, true)}
                            data-testid="btn-confirm-simplify"
                            className="mt-2 flex w-full items-center justify-center gap-1 rounded-md bg-emerald-500/25 py-1 text-[10px] font-medium text-emerald-100 hover:bg-emerald-500/35 transition"
                          >
                            <Check className="h-3 w-3" />
                            <span>确认简化（或竖起大拇指）</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="text-[10px] text-slate-400">候选函数模型（按 BIC 综合评分排序）</div>
                      {fitResult.candidates.map((cand) => (
                        <button
                          key={cand.type}
                          onClick={() => applyFitCandidate(cand, false)}
                          className={`rounded-xl border px-2.5 py-2 text-left transition ${
                            cand.type === fitResult.bestFit?.type
                              ? 'border-cyan-400/35 bg-cyan-500/10'
                              : 'border-white/8 bg-white/[0.02] hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-medium text-slate-200">{cand.name}</span>
                            <span className="font-mono text-slate-400">R² {formatNumber(cand.rSquared, 3)}</span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{cand.expression}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!fitResult && !isFitting && (
                  <p className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-400">
                    在底部工具栏点击画笔图标（或按 <kbd className="rounded bg-white/10 px-1">D</kbd>），用鼠标、触控或摄像头捏合手势绘制曲线，系统将自动进行多模型数值拟合与智能简化。
                  </p>
                )}
              </>
            )}

            {/* =============== 求导与切线动画 / 高阶导数模式 =============== */}
            {mode === 'derivative' && (
              <>
                <OverlayToggleBar />
                {/* 极简双页签切换：保持界面清爽克制 */}
                <div className="flex rounded-xl border border-white/10 bg-black/25 p-0.5 text-[11px]">
                  <button
                    type="button"
                    data-testid="deriv-tab-tangent"
                    onClick={() => setDerivativeSubView('tangent')}
                    className={`flex-1 rounded-lg py-1 font-medium transition ${
                      derivativeSubView === 'tangent'
                        ? 'bg-purple-500/25 text-purple-100 ring-1 ring-purple-400/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    切线几何
                  </button>
                  <button
                    type="button"
                    data-testid="deriv-tab-higher"
                    onClick={() => setDerivativeSubView('higher')}
                    className={`flex-1 rounded-lg py-1 font-medium transition ${
                      derivativeSubView === 'higher'
                        ? 'bg-purple-500/25 text-purple-100 ring-1 ring-purple-400/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    高阶导数
                  </button>
                </div>

                {derivativeSubView === 'tangent' ? (
                  <>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4].map((ord) => (
                        <button
                          key={ord}
                          onClick={() => runDerivative(activeFunctionId, ord)}
                          data-testid={`deriv-order-${ord}`}
                          className={`flex-1 rounded-lg border py-1 text-[11px] font-medium transition ${
                            derivativeOrder === ord
                              ? 'border-purple-400/50 bg-purple-500/20 text-purple-200'
                              : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                          }`}
                        >
                          {ord} 阶
                        </button>
                      ))}
                    </div>

                    {derivativeResult && !derivativeResult.error && (
                      <div className="rounded-xl border border-purple-400/35 bg-purple-500/10 p-3">
                        <div className="mb-1 text-[10px] text-purple-200">
                          {derivativeResult.order === 1 ? '一阶导函数' : `${derivativeResult.order} 阶连续导函数`}
                        </div>
                        <MathTex
                          display
                          tex={`f${derivativeResult.order <= 3 ? "'".repeat(derivativeResult.order) : `^{(${derivativeResult.order})}`}(x) = ${derivativeResult.resultLatex}`}
                          className="text-purple-100"
                        />
                        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span className="leading-snug">{derivativeResult.verificationNote}</span>
                        </div>
                      </div>
                    )}

                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
                      <div>
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="text-slate-400">切点横坐标 x</span>
                          <span className="font-mono text-sky-300">{formatNumber(tangentX, 2)}</span>
                        </div>
                        <input
                          type="range"
                          min={-5}
                          max={5}
                          step={0.05}
                          value={tangentX}
                          onChange={(e) => setTangentX(Number(e.target.value))}
                          className="cv-slider"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="text-slate-400">割线步长 Δx → 0</span>
                          <span className="font-mono text-amber-300">{formatNumber(secantDx, 3)}</span>
                        </div>
                        <input
                          type="range"
                          min={0.01}
                          max={2.5}
                          step={0.01}
                          value={secantDx}
                          onChange={(e) => setSecantDx(Number(e.target.value))}
                          className="cv-slider cv-slider-amber"
                        />
                      </div>
                      <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                        <span>同步形成导函数轨迹</span>
                        <input
                          type="checkbox"
                          checked={showDerivativeTrace}
                          onChange={(e) => setShowDerivativeTrace(e.target.checked)}
                          className="accent-purple-500"
                        />
                      </label>
                    </div>

                    {derivativeResult && derivativeResult.steps.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] text-slate-400">符号求导步骤</div>
                        {derivativeResult.steps.map((st, idx) => (
                          <div key={idx} className="rounded-xl border border-white/8 bg-white/[0.025] p-2.5">
                            <div className="text-[10px] font-medium text-purple-300">{idx + 1}. {st.rule}</div>
                            <p className="mt-0.5 text-[10px] text-slate-400">{st.description}</p>
                            <div className="mt-1 overflow-x-auto overflow-y-hidden py-0.5 text-slate-100">
                              <MathTex tex={st.latex} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {/* 高阶导数自由选阶（1~8 阶可多选）与探针位置 */}
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
                          <span>自选导数阶次（可多选）</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedDerivativeOrders([1, 2, 3])}
                              className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-white/10"
                            >
                              1-3阶
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedDerivativeOrders([])}
                              className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-400 hover:bg-white/10 hover:text-rose-200"
                            >
                              全清
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((ord) => {
                            const selected = selectedDerivativeOrders.includes(ord);
                            const chipColor = HIGHER_DERIVATIVE_COLORS[(ord - 1) % HIGHER_DERIVATIVE_COLORS.length];
                            return (
                              <button
                                key={ord}
                                type="button"
                                data-testid={`higher-order-chip-${ord}`}
                                onClick={() => toggleDerivativeOrderSelection(ord)}
                                style={
                                  selected
                                    ? {
                                        borderColor: `${chipColor}99`,
                                        backgroundColor: `${chipColor}26`,
                                        color: '#f8fafc',
                                      }
                                    : undefined
                                }
                                className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[11px] font-medium transition ${
                                  selected
                                    ? 'shadow-[0_0_8px_rgba(168,85,247,0.18)]'
                                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-slate-200'
                                }`}
                              >
                                {selected && (
                                  <span
                                    className="h-1.5 w-1.5 rounded-full"
                                    style={{ backgroundColor: chipColor, boxShadow: `0 0 5px ${chipColor}` }}
                                  />
                                )}
                                <span>{ord}阶</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="text-slate-400">探针横坐标 x₀</span>
                          <span className="font-mono text-sky-300">{formatNumber(tangentX, 2)}</span>
                        </div>
                        <input
                          type="range"
                          min={-5}
                          max={5}
                          step={0.05}
                          value={tangentX}
                          onChange={(e) => setTangentX(Number(e.target.value))}
                          className="cv-slider"
                        />
                      </div>
                    </div>

                    {/* 仅渲染已选中的阶梯导数列表 */}
                    {selectedDerivativeOrders.length === 0 || higherDerivatives.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/12 p-4 text-center text-[11px] text-slate-400">
                        {selectedDerivativeOrders.length === 0
                          ? '请点击上方任意阶次芯片（可多选组合同图对比）'
                          : '请先在左侧输入或选中一个有效的初等函数'}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {higherDerivatives
                          .filter((item) => selectedDerivativeOrders.includes(item.order))
                          .map((item) => {
                          const isHidden = hiddenDerivativeOrders.includes(item.order);
                          const isFocused = focusedDerivativeOrder === item.order;
                          const valAtProbe = !item.error && item.expression
                            ? compileExpression(item.expression).evaluate(tangentX)
                            : NaN;

                          // 1 阶单调性 / 2 阶凹凸性简洁微标
                          let geomTag = '';
                          if (Number.isFinite(valAtProbe)) {
                            if (item.order === 1) {
                              geomTag = Math.abs(valAtProbe) < 1e-2 ? '驻点' : valAtProbe > 0 ? '递增' : '递减';
                            } else if (item.order === 2) {
                              geomTag = Math.abs(valAtProbe) < 1e-2 ? '拐点候选' : valAtProbe > 0 ? '凹向上' : '凹向下';
                            }
                          }

                          return (
                            <div
                              key={item.order}
                              data-testid={`higher-item-${item.order}`}
                              onClick={() => !item.error && setFocusedDerivativeOrder(item.order)}
                              className={`rounded-xl border p-2 transition cursor-pointer ${
                                isFocused
                                  ? 'border-white/35 bg-white/10 ring-1 ring-white/20'
                                  : isHidden
                                    ? 'border-white/5 bg-white/[0.015] opacity-55'
                                    : 'border-white/8 bg-white/[0.03] hover:border-white/18'
                              }`}
                            >
                              <div className="flex items-start gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleDerivativeOrderVisible(item.order);
                                  }}
                                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/25 hover:bg-white/10"
                                  title={isHidden ? '显示该阶导数' : '隐藏该阶导数'}
                                >
                                  {isHidden ? (
                                    <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                                  ) : (
                                    <Eye className="h-3.5 w-3.5" style={{ color: item.color }} />
                                  )}
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1 text-[10px]">
                                    <span className="flex items-center gap-1.5 font-medium text-slate-200">
                                      <span
                                        className="h-2.5 w-1 rounded-full"
                                        style={{ backgroundColor: item.color, boxShadow: `0 0 6px ${item.color}` }}
                                      />
                                      <span>{item.order} 阶导数</span>
                                      {isFocused && <span className="rounded bg-white/15 px-1 text-[9px] text-white">聚焦中</span>}
                                    </span>
                                    {Number.isFinite(valAtProbe) && (
                                      <span className="font-mono text-slate-300">{formatNumber(valAtProbe, 3)}</span>
                                    )}
                                  </div>
                                  {item.error ? (
                                    <p className="mt-1 text-[10px] text-amber-200/85">{item.error}</p>
                                  ) : (
                                    <div className="cv-no-scrollbar mt-1 overflow-x-auto text-[11px] text-slate-100">
                                      <MathTex tex={`${item.label} = ${item.latex}`} />
                                    </div>
                                  )}
                                  {(geomTag || item.isZero) && (
                                    <div className="mt-1 flex items-center gap-1 text-[9px]">
                                      {geomTag && (
                                        <span className="rounded bg-white/8 px-1.5 py-0.5 text-slate-300">{geomTag}</span>
                                      )}
                                      {item.isZero && (
                                        <span className="rounded bg-slate-500/20 px-1.5 py-0.5 text-slate-300">恒为零函数</span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* =============== 泰勒展开与局部逼近模式 =============== */}
            {mode === 'taylor' && (
              <>
                <OverlayToggleBar />
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
                  {/* 经典示例一行快捷切换 */}
                  <div>
                    <div className="mb-1 text-[10px] text-slate-400">经典展开示例</div>
                    <div className="flex flex-wrap gap-1">
                      {[
                        { label: 'sin(x)', expr: 'sin(x)', x0: 0 },
                        { label: 'cos(x)', expr: 'cos(x)', x0: 0 },
                        { label: 'eˣ', expr: 'exp(x)', x0: 0 },
                        { label: 'ln(x)@1', expr: 'ln(x)', x0: 1 },
                        { label: '1/(1-x)', expr: '1/(1-x)', x0: 0 },
                      ].map((ex) => (
                        <button
                          key={ex.label}
                          type="button"
                          data-testid={`taylor-preset-${ex.label}`}
                          onClick={() => {
                            if (activeFn) {
                              updateFunctionExpression(activeFn.id, ex.expr);
                            } else {
                              addFunction(ex.expr, 'primary');
                            }
                            setTaylorCenter(ex.x0);
                          }}
                          className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-200 transition hover:border-teal-400/45 hover:bg-teal-500/15 hover:text-teal-100"
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 自选泰勒阶次（0~12 阶可多选同图对比） */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-1 text-[10px] text-slate-400">
                      <span>自选阶次（可多选对比）</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          data-testid="taylor-combo-odd"
                          onClick={() => setSelectedTaylorOrders([1, 3, 5])}
                          className="rounded border border-teal-400/30 bg-teal-500/10 px-1.5 py-0.5 text-[9px] text-teal-200 hover:bg-teal-500/20"
                        >
                          奇阶 1·3·5
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTaylorOrders([1, 2, 3])}
                          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-white/10"
                        >
                          前3阶
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTaylorOrders([taylorOrder || 5])}
                          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-white/10"
                        >
                          仅单阶
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      {Array.from({ length: 13 }, (_, ord) => {
                        const selected = selectedTaylorOrders.includes(ord);
                        const curve = taylorCurves.find((c) => c.order === ord);
                        const chipColor = curve?.color ?? TAYLOR_ORDER_COLORS[0];
                        return (
                          <button
                            key={ord}
                            type="button"
                            data-testid={`taylor-order-chip-${ord}`}
                            onClick={() => toggleTaylorOrderSelection(ord)}
                            style={
                              selected
                                ? {
                                    borderColor: `${chipColor}aa`,
                                    backgroundColor: `${chipColor}28`,
                                    color: '#f8fafc',
                                  }
                                : undefined
                            }
                            className={`rounded-lg border py-1 font-mono text-[10px] font-medium transition ${
                              selected
                                ? 'shadow-[0_0_8px_rgba(45,212,191,0.2)]'
                                : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-slate-200'
                            }`}
                          >
                            {ord}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 展开中心 x0 */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">展开中心 x₀</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step={0.1}
                          value={taylorCenter}
                          data-testid="taylor-center-input"
                          onChange={(e) => setTaylorCenter(Number(e.target.value))}
                          className="w-16 rounded border border-white/12 bg-black/35 px-1.5 py-0.5 text-right font-mono text-[11px] text-teal-200 outline-none focus:border-teal-400/50"
                        />
                        <button
                          type="button"
                          onClick={() => setTaylorCenter(0)}
                          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-white/10"
                        >
                          0
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaylorCenter(1)}
                          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-white/10"
                        >
                          1
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaylorCenter(Number((Math.PI / 2).toFixed(2)))}
                          className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-white/10"
                        >
                          π/2
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={5}
                      step={0.05}
                      value={Math.max(-5, Math.min(5, taylorCenter))}
                      onChange={(e) => setTaylorCenter(Number(e.target.value))}
                      className="cv-slider"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 pt-0.5 text-[11px] text-slate-300">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>显示主阶余项误差带</span>
                      <input
                        type="checkbox"
                        checked={showTaylorErrorBand}
                        onChange={(e) => setShowTaylorErrorBand(e.target.checked)}
                        className="accent-teal-400"
                      />
                    </label>
                    {selectedTaylorOrders.length === 1 && (
                      <label className="flex items-center justify-between cursor-pointer">
                        <span>对比上一阶 Tₙ₋₁（虚线）</span>
                        <input
                          type="checkbox"
                          checked={showTaylorPrevOrder}
                          onChange={(e) => setShowTaylorPrevOrder(e.target.checked)}
                          className="accent-teal-400"
                        />
                      </label>
                    )}
                  </div>
                </div>

                {/* 多项式结果卡 */}
                {taylorResult ? (
                  !taylorResult.isValidAtCenter ? (
                    <div
                      data-testid="taylor-error"
                      className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-[11px] leading-relaxed text-rose-200"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{taylorResult.error}</span>
                    </div>
                  ) : (
                    <>
                      <div className="rounded-xl border border-teal-400/35 bg-teal-500/10 p-3">
                        {/* 多选时提供详情阶次快速切换并同步聚焦曲线 */}
                        {taylorCurves.length > 1 && (
                          <div className="mb-2 flex flex-wrap items-center gap-1 border-b border-white/10 pb-2">
                            <span className="mr-0.5 text-[9px] text-slate-400">聚焦详情:</span>
                            {taylorCurves.map((c) => {
                              const isCurrent = taylorResult.order === c.order;
                              const isFocused = focusedTaylorOrder === c.order;
                              return (
                                <button
                                  key={c.order}
                                  type="button"
                                  onClick={() => setFocusedTaylorOrder(c.order)}
                                  style={
                                    isCurrent || isFocused
                                      ? { borderColor: `${c.color}aa`, backgroundColor: `${c.color}2a`, color: '#f8fafc' }
                                      : undefined
                                  }
                                  className="rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-300 transition hover:text-white"
                                >
                                  T{c.order}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="mb-1 flex items-center justify-between text-[10px] text-teal-200">
                          <span data-testid="taylor-order-value">{taylorResult.order} 阶泰勒多项式</span>
                          {Number.isFinite(taylorResult.maxErrorNearCenter) && (
                            <span className="font-mono text-slate-300">
                              ±1 误差 {taylorResult.maxErrorNearCenter < 1e-3
                                ? taylorResult.maxErrorNearCenter.toExponential(1)
                                : formatNumber(taylorResult.maxErrorNearCenter, 4)}
                            </span>
                          )}
                        </div>
                        <div className="cv-no-scrollbar overflow-x-auto text-teal-100">
                          <MathTex display tex={`T_{${taylorResult.order}}(x) = ${taylorResult.polynomialLatex}`} />
                        </div>
                        {taylorResult.note && (
                          <p className="mt-1.5 text-[10px] leading-snug text-amber-200/85">{taylorResult.note}</p>
                        )}
                      </div>

                      {/* 默认折叠的逐项导数明细 */}
                      <div className="rounded-xl border border-white/10 bg-white/[0.025] overflow-hidden">
                        <button
                          type="button"
                          data-testid="taylor-terms-toggle"
                          onClick={() => setTaylorTermsOpen((v) => !v)}
                          className="flex w-full items-center justify-between px-3 py-2 text-[11px] text-slate-300 transition hover:bg-white/[0.04]"
                        >
                          <span>查看逐项导数明细（共 {taylorResult.terms.length} 项）</span>
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${taylorTermsOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {taylorTermsOpen && (
                          <div className="cv-scroll max-h-56 divide-y divide-white/8 overflow-y-auto border-t border-white/8 px-2.5 py-1.5">
                            {taylorResult.terms.map((term) => (
                              <div key={term.order} className="py-1.5 text-[10px]">
                                <div className="flex items-center justify-between gap-2 text-slate-400">
                                  <span className="font-medium text-teal-300">k = {term.order}</span>
                                  <span className="font-mono text-slate-300">
                                    f⁽{term.order}⁾({formatNumber(taylorResult.center, 2)}) = {formatNumber(term.derivativeAtCenter, 4)}
                                  </span>
                                </div>
                                <div className="cv-no-scrollbar mt-0.5 overflow-x-auto text-slate-100">
                                  <MathTex tex={`\\text{项}_{${term.order}} = ${term.termLatex}`} />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  )
                ) : (
                  <div className="rounded-xl border border-dashed border-white/12 p-4 text-center text-[11px] text-slate-400">
                    请点击上方阶次芯片（0~12）或经典示例开始泰勒展开
                  </div>
                )}
              </>
            )}

            {/* =============== 不定积分模式 =============== */}
            {mode === 'integral' && (
              <>
                <div className="flex items-center gap-1.5">
                  {[1, 2].map((ord) => (
                    <button
                      key={ord}
                      onClick={() => runIndefiniteIntegral(activeFunctionId, ord)}
                      className={`flex-1 rounded-lg border py-1 text-[11px] font-medium transition ${
                        integralOrder === ord
                          ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                      }`}
                    >
                      {ord === 1 ? '一阶积分 ∫' : '二阶连续积分 ∫∫'}
                    </button>
                  ))}
                </div>

                {integralResult && (
                  <div
                    className={`rounded-xl border p-3 ${
                      integralResult.isElementary
                        ? 'border-amber-400/35 bg-amber-500/10'
                        : 'border-rose-400/35 bg-rose-500/10'
                    }`}
                  >
                    <div className="mb-1 text-[10px] font-medium text-amber-200">
                      {integralResult.isElementary ? '符号原函数（保留积分常数 +C）' : '非初等原函数（数值积分曲线）'}
                    </div>
                    <MathTex display tex={`F(x) = ${integralResult.resultLatex}`} className="text-amber-100" />
                    {integralResult.reason && (
                      <p className="mt-2 text-[10px] leading-relaxed text-rose-200">{integralResult.reason}</p>
                    )}
                    <div className="mt-1.5 text-[10px] leading-snug text-slate-300 break-words">
                      {integralResult.verificationNote}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-400">积分常数 C</span>
                      <span className="font-mono text-amber-300">{formatNumber(integralConstantC, 2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-4}
                      max={4}
                      step={0.1}
                      value={integralConstantC}
                      onChange={(e) => setIntegralConstantC(Number(e.target.value))}
                      className="cv-slider cv-slider-amber"
                    />
                  </div>
                  <label className="flex items-center justify-between text-[11px] text-slate-300 cursor-pointer">
                    <span>同时展示原函数族（平移对比）</span>
                    <input
                      type="checkbox"
                      checked={showAntiderivativeFamily}
                      onChange={(e) => setShowAntiderivativeFamily(e.target.checked)}
                      className="accent-amber-500"
                    />
                  </label>
                </div>

                {integralResult && integralResult.steps.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] text-slate-400">积分过程说明</div>
                    {integralResult.steps.map((st, idx) => (
                      <div key={idx} className="rounded-xl border border-white/8 bg-white/[0.025] p-2.5">
                        <div className="text-[10px] font-medium text-amber-300">{idx + 1}. {st.rule}</div>
                        <p className="mt-0.5 text-[10px] text-slate-400">{st.description}</p>
                        <div className="mt-1 overflow-x-auto overflow-y-hidden py-0.5 text-slate-100">
                          <MathTex tex={st.latex} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* =============== 定积分与黎曼和模式 =============== */}
            {mode === 'riemann' && (
              <>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] text-sky-300">下限 a</label>
                      <input
                        type="number"
                        step={0.1}
                        value={riemannA}
                        data-testid="riemann-a"
                        onChange={(e) => setRiemannBounds(Number(e.target.value), riemannB)}
                        className="w-full rounded-lg border border-white/12 bg-black/35 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-sky-400/50"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-amber-300">上限 b</label>
                      <input
                        type="number"
                        step={0.1}
                        value={riemannB}
                        data-testid="riemann-b"
                        onChange={(e) => setRiemannBounds(riemannA, Number(e.target.value))}
                        className="w-full rounded-lg border border-white/12 bg-black/35 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-amber-400/50"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      onClick={() => setRiemannBounds(0, 1)}
                      className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      [0, 1]
                    </button>
                    <button
                      onClick={() => {
                        setRiemannBounds(0, Number((2 * Math.PI).toFixed(6)));
                        useLabStore.getState().setViewport({ xMin: -1.4, xMax: 8.6, yMin: -2.8, yMax: 2.8 });
                      }}
                      className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      [0, 2π]
                    </button>
                    <button
                      onClick={() => setRiemannBounds(-2, 2)}
                      className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      [-2, 2]
                    </button>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">矩形数量 n（1 ~ 10000）</span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={riemannN}
                        onChange={(e) => setRiemannN(Number(e.target.value))}
                        className="w-16 rounded border border-white/12 bg-black/35 px-1.5 py-0.5 text-right font-mono text-[11px] text-sky-200"
                      />
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10000}
                      step={riemannN < 100 ? 1 : riemannN < 1000 ? 10 : 100}
                      value={riemannN}
                      onChange={(e) => setRiemannN(Number(e.target.value))}
                      className="cv-slider"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {([
                      ['left', '左端点'],
                      ['midpoint', '中点'],
                      ['right', '右端点'],
                    ] as const).map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => setRiemannMethod(id)}
                        className={`rounded-lg border py-1 text-[11px] transition ${
                          riemannMethod === id
                            ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {riemannResult && (
                  <>
                    <div className="rounded-xl border border-white/10 bg-black/30 p-2.5 overflow-x-auto">
                      <MathTex display tex={riemannResult.formulaLatex} className="text-sky-200 text-xs" />
                    </div>

                    {riemannResult.reference.hasSingularity ? (
                      <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-[11px] text-rose-200">
                        {riemannResult.reference.singularityNote}
                      </div>
                    ) : (
                      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 font-mono text-[11px]">
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-400">矩形宽度 Δx</span>
                          <span className="text-slate-100">{formatNumber(riemannResult.dx, 6)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-400">黎曼和近似值</span>
                          <span className="text-sky-300">{formatNumber(riemannResult.sum, 6)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-400">定积分参考值</span>
                          <span className="text-amber-300">
                            {riemannResult.reference.signedExact.exactText
                              ? `${riemannResult.reference.signedExact.exactText} (≈${riemannResult.reference.signedExact.decimal})`
                              : riemannResult.reference.signedExact.decimal}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-slate-400">当前近似误差</span>
                          <span className="text-purple-300">{formatNumber(riemannResult.absError, 6)}</span>
                        </div>
                        <div className="my-1 h-px bg-white/10" />
                        <div className="flex justify-between">
                          <span className="font-sans text-sky-300">x 轴上方贡献 (+)</span>
                          <span className="text-sky-300">+{formatNumber(riemannResult.reference.positiveArea, 4)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="font-sans text-rose-300">x 轴下方贡献 (-)</span>
                          <span className="text-rose-300">{formatNumber(riemannResult.reference.negativeArea, 4)}</span>
                        </div>
                        <div className="flex justify-between border-t border-white/10 pt-1.5">
                          <span className="font-sans text-emerald-300">实际几何面积 ∫|f|</span>
                          <span className="text-emerald-300">
                            {riemannResult.reference.geometricExact.exactText
                              ? `${riemannResult.reference.geometricExact.exactText} (≈${riemannResult.reference.geometricExact.decimal})`
                              : riemannResult.reference.geometricExact.decimal}
                          </span>
                        </div>
                        {riemannResult.isAggregatedRender && (
                          <div className="pt-1 font-sans text-[10px] text-slate-400">
                            注：n={riemannResult.n} 已使用高精度全量求和与聚合包络渲染确保 60 FPS。
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* =============== FTC 模式说明 =============== */}
            {mode === 'ftc' && (
              <div className="space-y-3 text-[11px] leading-relaxed text-slate-300">
                <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3">
                  <MathTex display tex="F(x) = \int_a^x f(t)\,dt \implies F'(x) = f(x)" className="text-emerald-100" />
                </div>
                <p className="text-slate-400">
                  在左侧或右侧画布上水平拖动（按住 Shift 拖动可调整下限 a），观察面积累积函数的切线斜率始终与原函数纵坐标完全相等，直观理解微积分的逆运算关系。
                </p>
              </div>
            )}

            {/* =============== 三维旋转体模式 =============== */}
            {mode === 'revolution' && (
              <>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
                  <div className="space-y-2">
                    <div>
                      <label className="mb-1 block text-[10px] text-sky-300">上边界 f(x)</label>
                      <MathExpressionInput
                        value={revConfig.upperExpr}
                        onChange={(val) => updateRev({ upperExpr: val })}
                        color="#38bdf8"
                        compact
                        testId="rev-upper"
                        ariaLabel="上边界函数"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] text-emerald-300">下边界 g(x)</label>
                      <MathExpressionInput
                        value={revConfig.lowerExpr}
                        onChange={(val) => updateRev({ lowerExpr: val })}
                        color="#34d399"
                        compact
                        testId="rev-lower"
                        ariaLabel="下边界函数"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">起点 a</label>
                      <input
                        type="number"
                        step={0.1}
                        value={revConfig.a}
                        onChange={(e) => updateRev({ a: Number(e.target.value) })}
                        className="w-full rounded-lg border border-white/12 bg-black/35 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">终点 b</label>
                      <input
                        type="number"
                        step={0.1}
                        value={revConfig.b}
                        onChange={(e) => updateRev({ b: Number(e.target.value) })}
                        className="w-full rounded-lg border border-white/12 bg-black/35 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                  </div>

                  {/* 快捷预设 */}
                  <div className="flex flex-wrap gap-1">
                    <button
                      onClick={() => updateRev({ upperExpr: 'x', lowerExpr: '0', a: 0, b: 1, axis: 'x', method: 'disk' })}
                      className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      y=x 绕x轴
                    </button>
                    <button
                      onClick={() => updateRev({ upperExpr: 'x', lowerExpr: '0', a: 0, b: 1, axis: 'y', method: 'shell' })}
                      className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      y=x 绕y轴
                    </button>
                    <button
                      onClick={() => updateRev({ upperExpr: 'x', lowerExpr: 'x^2', a: 0, b: 1, axis: 'x', method: 'washer' })}
                      className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      圆环 [x, x²]
                    </button>
                  </div>

                  {/* 旋转轴 */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['x', 'y'] as const).map((ax) => (
                      <button
                        key={ax}
                        onClick={() => updateRev({ axis: ax })}
                        data-testid={`rev-axis-${ax}`}
                        className={`rounded-lg border py-1 text-[11px] font-medium transition ${
                          revConfig.axis === ax
                            ? ax === 'x'
                              ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                              : 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/10 bg-white/[0.03] text-slate-400'
                        }`}
                      >
                        绕 {ax.toUpperCase()} 轴
                      </button>
                    ))}
                  </div>

                  {/* 积分方法 */}
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      ['disk', '圆盘法'],
                      ['washer', '圆环法'],
                      ['shell', '柱壳法'],
                    ] as const).map(([m, label]) => (
                      <button
                        key={m}
                        onClick={() => updateRev({ method: m })}
                        data-testid={`rev-method-${m}`}
                        className={`rounded-lg border py-1 text-[11px] transition ${
                          revConfig.method === m
                            ? 'border-sky-400/50 bg-sky-500/20 text-sky-100'
                            : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* 角度、切片数、高亮微元 */}
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-400">旋转角度</span>
                      <span className="font-mono text-sky-300">{Math.round(revConfig.angleDeg)}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={revConfig.angleDeg}
                      onChange={(e) => updateRev({ angleDeg: Number(e.target.value) })}
                      className="cv-slider"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-400">切片微元数量</span>
                      <span className="font-mono text-purple-300">{revConfig.slices}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={64}
                      step={1}
                      value={revConfig.slices}
                      onChange={(e) => updateRev({ slices: Number(e.target.value) })}
                      className="cv-slider cv-slider-purple"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="text-slate-400">高亮微元索引</span>
                      <span className="font-mono text-amber-300">第 {revConfig.selectedSliceIndex + 1} 片</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, revConfig.slices - 1)}
                      step={1}
                      value={Math.min(revConfig.selectedSliceIndex, Math.max(0, revConfig.slices - 1))}
                      onChange={(e) => updateRev({ selectedSliceIndex: Number(e.target.value) })}
                      className="cv-slider cv-slider-amber"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1 text-[11px] text-slate-300">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={revConfig.showCrossSection}
                        onChange={(e) => updateRev({ showCrossSection: e.target.checked })}
                        className="accent-sky-500"
                      />
                      <span>剖面观察</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={revConfig.show2DRegion}
                        onChange={(e) => updateRev({ show2DRegion: e.target.checked })}
                        className="accent-sky-500"
                      />
                      <span>显示二维区域</span>
                    </label>
                  </div>
                </div>

                {revResult && !revResult.hasError && (
                  <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px]">
                    <div className="text-[10px] font-medium text-slate-300">当前积分公式</div>
                    <div className="overflow-x-auto rounded-lg bg-black/30 p-2 text-sky-200">
                      <MathTex display tex={revResult.activeMethod.formulaLatex} />
                    </div>
                    <div className="space-y-1 font-mono text-[10px]">
                      <div className="flex justify-between">
                        <span className="font-sans text-slate-400">圆盘/圆环法体积：</span>
                        <span className="text-purple-200">
                          {revResult.diskOrWasherSummary.exact.exactText ?? formatNumber(revResult.diskOrWasherSummary.volume, 5)}
                          {' '}(≈{formatNumber(revResult.diskOrWasherSummary.volume, 5)})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-slate-400">柱壳法体积：</span>
                        <span className="text-emerald-200">
                          {revResult.shellSummary.exact.exactText ?? formatNumber(revResult.shellSummary.volume, 5)}
                          {' '}(≈{formatNumber(revResult.shellSummary.volume, 5)})
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-white/10 pt-1">
                        <span className="font-sans text-slate-400">两法差值校验：</span>
                        <span className={revResult.methodsConsistent ? 'text-emerald-300' : 'text-amber-300'}>
                          {revResult.methodDifference.toExponential(2)} {revResult.methodsConsistent ? '（一致）' : ''}
                        </span>
                      </div>
                    </div>
                    {revResult.activeMethod.note && (
                      <p className="text-[10px] text-slate-400">{revResult.activeMethod.note}</p>
                    )}
                  </div>
                )}

                {revResult && revResult.hasError && (
                  <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-[11px] text-rose-200">
                    {revResult.error}
                  </div>
                )}
              </>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
