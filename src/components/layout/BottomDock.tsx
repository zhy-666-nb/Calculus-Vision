import {
  Activity,
  BarChart3,
  Box,
  Compass,
  GitBranch,
  Hand,
  Layers,
  MousePointer2,
  Pause,
  PenTool,
  Play,
  Redo2,
  RotateCcw,
  Sigma,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLabStore } from '../../store/useLabStore';
import type { LabMode } from '../../types/calculus';

const MODES: { id: LabMode; label: string; icon: typeof Compass; accent: string }[] = [
  { id: 'explore', label: '探索', icon: Compass, accent: 'text-sky-300 bg-sky-500/20 border-sky-400/40' },
  { id: 'derivative', label: '求导', icon: Activity, accent: 'text-purple-300 bg-purple-500/20 border-purple-400/40' },
  { id: 'taylor', label: '泰勒', icon: Layers, accent: 'text-teal-300 bg-teal-500/20 border-teal-400/40' },
  { id: 'integral', label: '积分', icon: Sigma, accent: 'text-amber-300 bg-amber-500/20 border-amber-400/40' },
  { id: 'riemann', label: '黎曼和', icon: BarChart3, accent: 'text-sky-200 bg-sky-500/20 border-sky-400/40' },
  { id: 'ftc', label: '基本定理', icon: GitBranch, accent: 'text-emerald-300 bg-emerald-500/20 border-emerald-400/40' },
  { id: 'revolution', label: '3D 旋转体', icon: Box, accent: 'text-indigo-200 bg-indigo-500/20 border-indigo-400/40' },
];

/**
 * 底部悬浮工具栏：模式切换、绘制/平移工具、撤销重绘、动画播放控制与手势速查提示
 */
export function BottomDock() {
  const mode = useLabStore((s) => s.mode);
  const toolMode = useLabStore((s) => s.toolMode);
  const setMode = useLabStore((s) => s.setMode);
  const setToolMode = useLabStore((s) => s.setToolMode);
  const undoStroke = useLabStore((s) => s.undoStroke);
  const redoStroke = useLabStore((s) => s.redoStroke);
  const clearAll = useLabStore((s) => s.clearAll);
  const zoomViewport = useLabStore((s) => s.zoomViewport);
  const resetViewport = useLabStore((s) => s.resetViewport);
  const isTangentAnimating = useLabStore((s) => s.isTangentAnimating);
  const setTangentAnimating = useLabStore((s) => s.setTangentAnimating);
  const isRiemannAnimating = useLabStore((s) => s.isRiemannAnimating);
  const setRiemannAnimating = useLabStore((s) => s.setRiemannAnimating);
  const isTaylorAnimating = useLabStore((s) => s.isTaylorAnimating);
  const setTaylorAnimating = useLabStore((s) => s.setTaylorAnimating);
  const taylorOrder = useLabStore((s) => s.taylorOrder);
  const setTaylorOrder = useLabStore((s) => s.setTaylorOrder);
  const activeGesture = useLabStore((s) => s.activeGesture);
  const gestureLabel = useLabStore((s) => s.gestureLabel);
  const setSettingsOpen = useLabStore((s) => s.setSettingsOpen);

  const isAnimating =
    (mode === 'derivative' && isTangentAnimating) ||
    (mode === 'riemann' && isRiemannAnimating) ||
    (mode === 'taylor' && isTaylorAnimating);

  const handleTogglePlay = () => {
    if (mode === 'derivative') {
      setTangentAnimating(!isTangentAnimating);
    } else if (mode === 'riemann') {
      setRiemannAnimating(!isRiemannAnimating);
    } else if (mode === 'taylor') {
      if (!isTaylorAnimating && taylorOrder >= 10) {
        setTaylorOrder(0);
      }
      setTaylorAnimating(!isTaylorAnimating);
    } else {
      setMode('derivative');
      setTangentAnimating(true);
    }
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-30 flex flex-col items-center gap-1.5 px-2.5 lg:bottom-3 lg:px-4">
      {/* 手势轻量提示胶囊（移动端仅在真实检测到手势时浮现，平时收起留白） */}
      <button
        onClick={() => setSettingsOpen(true)}
        className={`pointer-events-auto items-center gap-2 rounded-full border border-white/10 bg-[#070b14]/75 px-3 py-0.5 text-[10px] text-slate-400 backdrop-blur-md transition hover:border-sky-400/40 hover:text-slate-200 ${
          activeGesture !== 'none' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        <Hand className={`h-3 w-3 shrink-0 ${activeGesture !== 'none' ? 'text-sky-400' : 'text-slate-500'}`} />
        <span className="truncate">
          {activeGesture !== 'none'
            ? gestureLabel
            : '手势提示：捏合绘制 · 右滑求导 · 左滑积分 · 握拳黎曼和 · 张掌保持暂停（点击查看全部）'}
        </span>
      </button>

      {/* 主悬浮 Dock：移动端 justify-start 支持完整横滑不截断左侧，桌面端居中 */}
      <div className="cv-glass-strong cv-no-scrollbar pointer-events-auto flex max-w-full flex-nowrap items-center justify-start gap-0.5 overflow-x-auto whitespace-nowrap rounded-2xl px-1.5 py-1.5 lg:max-w-[96vw] lg:justify-center lg:px-2">
        {/* 模式切换 */}
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              data-testid={`mode-${m.id}`}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                active
                  ? m.accent
                  : 'border-transparent text-slate-400 hover:bg-white/8 hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{m.label}</span>
            </button>
          );
        })}

        <div className="mx-1 h-5 w-px bg-white/12" />

        {/* 2D 鼠标/触控工具 */}
        {mode !== 'revolution' && mode !== 'ftc' && (
          <>
            <button
              onClick={() => setToolMode('pan')}
              className={`rounded-lg p-1.5 transition ${toolMode === 'pan' ? 'bg-white/15 text-sky-300' : 'text-slate-400 hover:text-white'}`}
              title="拖拽平移视窗 (V)"
            >
              <MousePointer2 className="h-4 w-4" />
            </button>
            <button
              onClick={() => setToolMode('draw')}
              data-testid="tool-draw"
              className={`rounded-lg p-1.5 transition ${toolMode === 'draw' ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50' : 'text-slate-400 hover:text-white'}`}
              title="自由手绘函数曲线 (D)"
            >
              <PenTool className="h-4 w-4" />
            </button>
            <button
              onClick={undoStroke}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white transition"
              title="撤销绘制 (Ctrl+Z)"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              onClick={redoStroke}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white transition"
              title="重绘 / 恢复 (Ctrl+Y)"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              onClick={clearAll}
              data-testid="btn-clear-all"
              className="flex items-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition"
              title="一键清空画布上的全部函数、轨迹与计算结果 (Delete / Shift+C)"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>一键清空</span>
            </button>

            <div className="mx-1 h-5 w-px bg-white/12" />

            <button
              onClick={() => zoomViewport(0.8)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white transition"
              title="放大坐标系 (+)"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              onClick={() => zoomViewport(1.25)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white transition"
              title="缩小坐标系 (-)"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              onClick={resetViewport}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white transition"
              title="重置视图 (R)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        {/* 动画播放控制 */}
        {(mode === 'derivative' || mode === 'riemann' || mode === 'taylor') && (
          <>
            <div className="mx-1 h-5 w-px bg-white/12" />
            <button
              onClick={handleTogglePlay}
              data-testid="btn-play-anim"
              className="flex items-center gap-1 rounded-xl border border-purple-400/35 bg-purple-500/20 px-2.5 py-1.5 text-xs font-medium text-purple-100 hover:bg-purple-500/30 transition"
              title="播放/暂停微积分演示动画 (Space)"
            >
              {isAnimating ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>
                {isAnimating ? '暂停' : mode === 'riemann' ? '细分动画' : mode === 'taylor' ? '逐阶逼近' : '切线动画'}
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
