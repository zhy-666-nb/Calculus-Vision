import { useState } from 'react';
import { Eye, EyeOff, History, Plus, Trash2, FolderOpen, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLabStore } from '../../store/useLabStore';
import { MathTex } from '../common/MathTex';

const QUICK_EXAMPLES = [
  { label: 'x²', expr: 'x^2' },
  { label: '2x', expr: '2*x' },
  { label: 'sin(x)', expr: 'sin(x)' },
  { label: '1/x', expr: '1/x' },
  { label: 'e⁻ˣ²', expr: 'exp(-x^2)' },
  { label: '|x|', expr: 'abs(x)' },
  { label: 'ln(x)', expr: 'ln(x)' },
  { label: '分段', expr: '{ x < 0: -x; x >= 0: x^2 }' },
];

/**
 * 左侧可折叠面板：函数列表、表达式输入编辑、运算历史与实验存档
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
  const showToast = useLabStore((s) => s.showToast);

  const [newExpr, setNewExpr] = useState('');
  const [tab, setTab] = useState<'functions' | 'history' | 'saved'>('functions');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpr.trim()) return;
    const item = addFunction(newExpr.trim(), 'primary');
    if (item.error) showToast(item.error);
    setNewExpr('');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="cv-glass fixed inset-x-2.5 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex max-h-[56dvh] w-auto flex-col overflow-hidden rounded-2xl lg:inset-x-auto lg:top-16 lg:bottom-20 lg:left-4 lg:max-h-none lg:w-72"
        >
          {/* 移动端抽屉拖拽指示条 */}
          <div className="flex items-center justify-center pt-1.5 lg:hidden">
            <span className="h-1 w-9 rounded-full bg-white/20" />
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
            <div className="cv-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
              {/* 添加新表达式 */}
              <form onSubmit={handleAdd} className="flex gap-1.5">
                <input
                  value={newExpr}
                  onChange={(e) => setNewExpr(e.target.value)}
                  data-testid="expr-input"
                  placeholder="输入如 sin(x), x^2-1"
                  className="min-w-0 flex-1 rounded-xl border border-white/12 bg-black/35 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400/60"
                />
                <button
                  type="submit"
                  data-testid="btn-add-expr"
                  className="flex items-center justify-center rounded-xl border border-sky-400/40 bg-sky-500/20 px-2.5 text-sky-200 hover:bg-sky-500/30 transition"
                  title="添加函数"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              {/* 快捷输入样本与一键清空 */}
              <div className="flex flex-wrap items-center gap-1">
                {QUICK_EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    onClick={() => updateFunctionExpression(activeFunctionId, ex.expr)}
                    className="rounded-lg border border-white/10 bg-white/4 px-2 py-0.5 text-[10px] text-slate-300 hover:border-sky-400/40 hover:bg-sky-500/15 hover:text-white transition"
                    title={`替换当前选中函数为 ${ex.expr}`}
                  >
                    {ex.label}
                  </button>
                ))}
                <button
                  onClick={clearAll}
                  data-testid="btn-left-clear-all"
                  className="ml-auto flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/12 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-500/25 transition"
                  title="清空全部函数与轨迹"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                  <span>一键清空</span>
                </button>
              </div>

              {/* 函数卡片列表 */}
              <div className="flex flex-col gap-2">
                {functions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-3 py-6 text-center text-[11px] leading-relaxed text-slate-400">
                    画布已清空<br />
                    可直接空中手绘、点击上方预设<br />
                    或在输入框中添加新函数
                  </div>
                ) : (
                  functions.map((fn) => {
                  const isActive = fn.id === activeFunctionId;
                  return (
                    <div
                      key={fn.id}
                      onClick={() => setActiveFunctionId(fn.id)}
                      className={`rounded-xl border p-2.5 transition cursor-pointer ${
                        isActive
                          ? 'border-sky-400/45 bg-sky-500/10'
                          : 'border-white/8 bg-white/[0.03] hover:border-white/18'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: fn.color, boxShadow: `0 0 8px ${fn.color}` }}
                          />
                          <span className="font-medium text-slate-200">{fn.label}</span>
                          <span className="rounded bg-white/8 px-1.5 py-0.5 text-[9px] text-slate-400">
                            {fn.role === 'derivative'
                              ? '导函数'
                              : fn.role === 'integral'
                                ? fn.isElementary === false
                                  ? '数值积分'
                                  : '原函数'
                                : fn.role === 'fitted'
                                  ? '拟合'
                                  : fn.role === 'spline'
                                    ? '样条'
                                    : '原函数'}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => toggleFunctionVisible(fn.id)}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                            title={fn.visible ? '隐藏曲线' : '显示曲线'}
                          >
                            {fn.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            onClick={() => removeFunction(fn.id)}
                            className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-rose-300"
                            title="移除函数"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {fn.role !== 'spline' && fn.role !== 'integral' ? (
                        <input
                          value={fn.expression}
                          onChange={(e) => updateFunctionExpression(fn.id, e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          data-testid={isActive ? 'active-expr-editor' : undefined}
                          className="w-full rounded-lg border border-white/10 bg-black/35 px-2.5 py-1 font-mono text-[11px] text-slate-100 outline-none focus:border-sky-400/50"
                        />
                      ) : (
                        <div className="overflow-x-auto rounded-lg bg-black/25 px-2 py-1 text-xs text-amber-200">
                          <MathTex tex={fn.latex} />
                        </div>
                      )}

                      {fn.error && (
                        <p className="mt-1 text-[10px] text-rose-300">{fn.error}</p>
                      )}
                      {fn.note && (
                        <p className="mt-1 text-[10px] leading-relaxed text-amber-200/80">{fn.note}</p>
                      )}
                    </div>
                  );
                })
                )}
              </div>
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
                    <p className="text-slate-400 leading-snug">{item.detail}</p>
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
                  点击右上角保存图标<br />可将当前函数与模式存入本地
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
