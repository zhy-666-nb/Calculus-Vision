import { useState } from 'react';
import { ChevronDown, Eye, EyeOff, FolderOpen, History, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLabStore } from '../../store/useLabStore';
import { useResizablePanel } from '../../hooks/useResizablePanel';
import { MathExpressionInput } from '../common/MathExpressionInput';
import { MathTex } from '../common/MathTex';

const QUICK_EXAMPLES = [
  { label: 'x²', expr: 'x^2' },
  { label: '2x', expr: '2*x' },
  { label: 'sin(x)', expr: 'sin(x)' },
  { label: 'tan²(x)', expr: '(tan(x))^2' },
  { label: '1/x', expr: '1/x' },
  { label: 'e⁻ˣ²', expr: 'exp(-x^2)' },
  { label: '|x|', expr: 'abs(x)' },
  { label: 'ln(x)', expr: 'ln(x)' },
  { label: '分段', expr: '{ x < 0: -x; x >= 0: x^2 }' },
];

/**
 * 左侧可折叠面板（移动端为底部半屏抽屉）：
 * 借鉴 calculus-lab 的一体化函数公式列表、内联数学键盘、实时 KaTeX 预览与经典示例选择器
 */
export function LeftPanel() {
  const open = useLabStore((s) => s.leftPanelOpen);
  const functions = useLabStore((s) => s.functions);
  const activeFunctionId = useLabStore((s) => s.activeFunctionId);
  const history = useLabStore((s) => s.history);
  const savedExperiments = useLabStore((s) => s.savedExperiments);
  const addFunction = useLabStore((s) => s.addFunction);
  const updateFunctionExpression = useLabStore((s) => s.updateFunctionExpression);
  const toggleFunctionVisible = useLabStore((s) => s.toggleFunctionVisible);
  const removeFunction = useLabStore((s) => s.removeFunction);
  const setActiveFunctionId = useLabStore((s) => s.setActiveFunctionId);
  const setLeftPanelOpen = useLabStore((s) => s.setLeftPanelOpen);
  const clearAll = useLabStore((s) => s.clearAll);
  const loadExperiment = useLabStore((s) => s.loadExperiment);
  const deleteExperiment = useLabStore((s) => s.deleteExperiment);

  const [tab, setTab] = useState<'functions' | 'history' | 'saved'>('functions');
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [newlyAddedId, setNewlyAddedId] = useState<string | null>(null);

  const resize = useResizablePanel({
    storageKey: 'left',
    defaultDesktopWidth: 320,
    minDesktopWidth: 260,
    maxDesktopWidth: 520,
    defaultMobileHeightRatio: 0.56,
    minMobileHeight: 180,
    closeThreshold: 140,
    edge: 'right',
    onClose: () => setLeftPanelOpen(false),
  });

  const handleAddFunction = () => {
    const item = addFunction('', 'primary');
    setNewlyAddedId(item.id);
    setActiveFunctionId(item.id);
  };

  const handlePickExample = (expr: string) => {
    if (functions.length === 0 || !activeFunctionId) {
      addFunction(expr, 'primary');
    } else {
      updateFunctionExpression(activeFunctionId, expr);
    }
    setExamplesOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          style={resize.sizeStyle}
          data-testid="left-panel"
          className={`cv-glass fixed inset-x-2.5 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex w-auto flex-col overflow-hidden rounded-2xl lg:inset-x-auto lg:top-16 lg:bottom-20 lg:left-4 ${
            resize.isDragging ? 'select-none' : ''
          }`}
        >
          {/* 移动端抽屉顶部拖拽调整高度手柄（支持双击切三档高度、下滑收起） */}
          <div
            {...resize.mobileHandleProps}
            data-testid="left-resize-handle"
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

          {/* 桌面端右侧内边缘左右拖拽调整宽度条（双击恢复默认宽度） */}
          <div
            {...resize.desktopHandleProps}
            data-testid="left-desktop-resize-handle"
            className="group absolute inset-y-3 right-0 z-30 hidden w-2.5 cursor-ew-resize touch-none items-center justify-center lg:flex"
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

          {/* 顶部分段标签 */}
          <div className="flex items-center gap-1 border-b border-white/10 p-1.5 text-[11px]">
            {[
              { id: 'functions', label: '函数列表' },
              { id: 'history', label: '运算历史' },
              { id: 'saved', label: '实验存档' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`flex-1 whitespace-nowrap rounded-xl py-1.5 font-medium transition ${
                  tab === t.id ? 'bg-white/12 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              onClick={() => setLeftPanelOpen(false)}
              className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
              title="收起函数面板"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {tab === 'functions' && (
            <div className="cv-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
              {/* 顶部精简操作条：经典示例折叠开关 + 一键清空 */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setExamplesOpen((v) => !v)}
                  data-testid="btn-toggle-examples"
                  className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition ${
                    examplesOpen
                      ? 'border-sky-400/45 bg-sky-500/18 text-sky-200'
                      : 'border-white/12 bg-white/[0.04] text-slate-300 hover:border-sky-400/35 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3 w-3 text-sky-300" />
                  <span>经典示例</span>
                  <ChevronDown className={`h-3 w-3 transition-transform ${examplesOpen ? 'rotate-180' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  data-testid="btn-left-clear-all"
                  className="flex items-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/12 px-2.5 py-1 text-[11px] text-rose-200 transition hover:bg-rose-500/25"
                  title="清空全部函数与轨迹"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>一键清空</span>
                </button>
              </div>

              {/* 经典示例网格 */}
              {examplesOpen && (
                <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-black/25 p-2">
                  {QUICK_EXAMPLES.map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      onClick={() => handlePickExample(ex.expr)}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[11px] text-slate-200 transition hover:border-sky-400/45 hover:bg-sky-500/15 hover:text-white"
                      title={`填入 ${ex.expr}`}
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              )}

              {/* 清爽一体化函数列表 */}
              <div className="flex flex-col gap-2">
                {functions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-3 py-5 text-center text-[11px] leading-relaxed text-slate-400">
                    画布已清空<br />
                    点击下方「+ 添加函数」、打开「经典示例」<br />
                    或直接用摄像头/画笔在空中绘制
                  </div>
                ) : (
                  functions.map((fn) => {
                    const isActive = fn.id === activeFunctionId;
                    const isEditable = fn.role !== 'spline' && fn.role !== 'integral';
                    const roleText =
                      fn.role === 'derivative'
                        ? '导函数'
                        : fn.role === 'integral'
                          ? fn.isElementary === false
                            ? '数值积分'
                            : '原函数'
                          : fn.role === 'fitted'
                            ? '拟合'
                            : fn.role === 'spline'
                              ? '样条'
                              : '';

                    return (
                      <div
                        key={fn.id}
                        onClick={() => setActiveFunctionId(fn.id)}
                        className={`rounded-xl border p-2 transition cursor-pointer ${
                          isActive
                            ? 'border-sky-400/45 bg-sky-500/[0.08]'
                            : 'border-white/8 bg-white/[0.03] hover:border-white/18'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {/* 左侧：语义色显隐按钮 */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFunctionVisible(fn.id);
                            }}
                            className="mt-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/25 transition hover:bg-white/10"
                            title={fn.visible ? '隐藏曲线' : '显示曲线'}
                          >
                            {fn.visible ? (
                              <Eye className="h-3.5 w-3.5" style={{ color: fn.color }} />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                            )}
                          </button>

                          {/* 中间：一体化公式输入框 + 实时 KaTeX 预览 + 数学键盘 */}
                          <div className="min-w-0 flex-1">
                            {isEditable ? (
                              <MathExpressionInput
                                value={fn.expression}
                                onChange={(val) => updateFunctionExpression(fn.id, val)}
                                prefix={`${fn.label} =`}
                                placeholder="点右侧图标用数学键盘"
                                color={fn.color}
                                error={fn.expression.trim() ? fn.error : undefined}
                                autoFocusPad={fn.id === newlyAddedId}
                                testId={isActive ? 'active-expr-editor' : undefined}
                                ariaLabel={`${fn.label} 函数表达式`}
                              />
                            ) : (
                              <div className="rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5">
                                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: fn.color, boxShadow: `0 0 6px ${fn.color}` }}
                                  />
                                  <span>{fn.label}</span>
                                  {roleText && <span className="rounded bg-white/8 px-1 py-0.2 text-[9px]">{roleText}</span>}
                                </div>
                                <div className="cv-no-scrollbar overflow-x-auto text-xs text-amber-200">
                                  <MathTex tex={fn.latex} />
                                </div>
                              </div>
                            )}

                            {/* 派生角色与附加说明 */}
                            {isEditable && (roleText || fn.note) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1">
                                {roleText && (
                                  <span
                                    className="rounded bg-white/8 px-1.5 py-0.5 text-[9px] text-slate-300"
                                    style={{ borderLeft: `2px solid ${fn.color}` }}
                                  >
                                    {roleText}
                                  </span>
                                )}
                                {fn.note && <span className="text-[10px] text-amber-200/80">{fn.note}</span>}
                              </div>
                            )}
                            {!isEditable && fn.note && (
                              <p className="mt-1 px-1 text-[10px] leading-relaxed text-amber-200/80">{fn.note}</p>
                            )}
                          </div>

                          {/* 右侧：删除按钮 */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeFunction(fn.id);
                            }}
                            className="mt-1.5 shrink-0 rounded-lg p-1 text-slate-500 transition hover:bg-white/10 hover:text-rose-300"
                            title="移除函数"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* 仿 calculus-lab 整宽「+ 添加函数」按钮 */}
              <button
                type="button"
                onClick={handleAddFunction}
                data-testid="btn-add-expr"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/12 py-2.5 text-xs font-medium text-sky-200 transition hover:border-sky-400/60 hover:bg-sky-500/20"
              >
                <Plus className="h-4 w-4" />
                <span>添加函数</span>
              </button>
            </div>
          )}

          {tab === 'history' && (
            <div className="cv-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
              {history.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">暂无运算记录</div>
              ) : (
                history.map((item) => (
                  <div key={item.id} className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5 text-[11px]">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1 font-medium text-sky-300">
                        <History className="h-3 w-3" />
                        {item.action}
                      </span>
                      <span className="font-mono text-[9px] text-slate-500">
                        {new Date(item.timestamp).toLocaleTimeString('zh-CN', { hour12: false })}
                      </span>
                    </div>
                    <p className="leading-snug text-slate-400">{item.detail}</p>
                    {item.latex && (
                      <div className="mt-1.5 overflow-x-auto text-slate-200">
                        <MathTex tex={item.latex} />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="cv-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
              {savedExperiments.length === 0 ? (
                <div className="py-10 text-center text-xs leading-relaxed text-slate-500">
                  点击右上角保存图标（移动端在设置中）<br />可将当前函数与模式存入本地
                </div>
              ) : (
                savedExperiments.map((exp) => (
                  <div key={exp.id} className="rounded-xl border border-white/8 bg-white/[0.03] p-2.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-slate-200">{exp.name}</span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => loadExperiment(exp.id)}
                          className="rounded-md border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/25"
                          title="恢复实验"
                        >
                          <FolderOpen className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => deleteExperiment(exp.id)}
                          className="rounded-md p-0.5 text-slate-500 hover:text-rose-300"
                          title="删除记录"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400">
                      {exp.functions.length} 条函数 · {new Date(exp.savedAt).toLocaleString('zh-CN', { hour12: false })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
