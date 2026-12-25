import {
  Camera,
  Download,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Save,
  Settings,
  Sparkles,
} from 'lucide-react';
import { useLabStore } from '../../store/useLabStore';
import type { LabMode } from '../../types/calculus';

const MODE_LABELS: Record<LabMode, string> = {
  explore: '探索与拟合',
  derivative: '求导与切线',
  taylor: '泰勒展开',
  integral: '不定积分',
  riemann: '黎曼和',
  ftc: '微积分基本定理',
  revolution: '3D 旋转体',
};

interface TopBarProps {
  onExportPng: () => void;
}

/**
 * 顶部状态栏：
 * - 桌面端（lg+）：左右双玻璃浮岛完整遥测与快捷按钮
 * - 移动端（<lg）：单行全宽紧凑玻璃顶栏，杜绝竖排折行与溢出
 */
export function TopBar({ onExportPng }: TopBarProps) {
  const mode = useLabStore((s) => s.mode);
  const fps = useLabStore((s) => s.fps);
  const cameraStatus = useLabStore((s) => s.cameraStatus);
  const cameraDesiredActive = useLabStore((s) => s.cameraDesiredActive);
  const toggleCameraDesired = useLabStore((s) => s.toggleCameraDesired);
  const gestureFps = useLabStore((s) => s.gestureFps);
  const isFullscreen = useLabStore((s) => s.isFullscreen);
  const leftPanelOpen = useLabStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useLabStore((s) => s.rightPanelOpen);
  const setLeftPanelOpen = useLabStore((s) => s.setLeftPanelOpen);
  const setRightPanelOpen = useLabStore((s) => s.setRightPanelOpen);
  const setSettingsOpen = useLabStore((s) => s.setSettingsOpen);
  const toggleFullscreen = useLabStore((s) => s.toggleFullscreen);
  const saveCurrentExperiment = useLabStore((s) => s.saveCurrentExperiment);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-2.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 lg:px-4 lg:py-3">
      {/* 左侧品牌与面板开关 */}
      <div className="cv-glass pointer-events-auto flex min-w-0 items-center gap-1.5 rounded-2xl px-2 py-1.5 lg:gap-2.5 lg:px-3.5 lg:py-2">
        <button
          onClick={() => setLeftPanelOpen(!leftPanelOpen)}
          className={`shrink-0 rounded-lg p-1.5 transition ${leftPanelOpen ? 'bg-white/10 text-sky-300' : 'text-slate-400 hover:text-white'}`}
          title="切换函数面板"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
        <div className="flex min-w-0 items-center gap-1.5 lg:gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-gradient-to-br from-sky-500/30 via-purple-500/30 to-amber-500/20 lg:h-7 lg:w-7 lg:rounded-xl">
            <Sparkles className="h-3.5 w-3.5 text-sky-300 lg:h-4 lg:w-4" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate whitespace-nowrap text-xs font-semibold tracking-wide text-slate-100 lg:text-sm">
              Calculus Vision
            </div>
            <div className="hidden whitespace-nowrap text-[10px] text-slate-400 sm:block">空间数学实验室</div>
          </div>
        </div>
        <div className="mx-1 hidden h-4 w-px shrink-0 bg-white/12 sm:block" />
        <span className="hidden shrink-0 whitespace-nowrap rounded-full border border-sky-400/30 bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-medium text-sky-200 sm:inline-block">
          {MODE_LABELS[mode]}
        </span>
      </div>

      {/* 右侧状态遥测与功能按钮 */}
      <div className="cv-glass pointer-events-auto flex shrink-0 items-center gap-1 rounded-2xl px-2 py-1 text-[11px] lg:gap-2 lg:px-3 lg:py-1.5">
        <button
          type="button"
          data-testid="btn-toggle-camera"
          onClick={toggleCameraDesired}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1 font-medium transition lg:gap-1.5 lg:px-2.5 ${
            cameraStatus === 'active'
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.28)] hover:bg-emerald-500/30'
              : cameraStatus === 'loading' || cameraDesiredActive
                ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-sky-400/45 bg-sky-500/20 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.22)] hover:bg-sky-500/30'
          }`}
          title={cameraStatus === 'active' ? '点击关闭摄像头体感追踪' : '点击开启本地摄像头体感追踪'}
        >
          {cameraStatus === 'active' && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399] lg:h-2 lg:w-2" />
          )}
          <Camera className={`h-3.5 w-3.5 shrink-0 ${cameraStatus === 'active' ? 'text-emerald-300' : cameraStatus === 'loading' ? 'text-amber-300' : 'text-sky-300'}`} />
          <span className="hidden lg:inline">
            {cameraStatus === 'active'
              ? `体感追踪中 · ${gestureFps || 30} FPS`
              : cameraStatus === 'loading'
                ? '正在启动体感...'
                : cameraStatus === 'denied'
                  ? '重试摄像头体感'
                  : '开启摄像头体感'}
          </span>
          <span className="lg:hidden">
            {cameraStatus === 'active'
              ? '追踪中'
              : cameraStatus === 'loading'
                ? '启动中'
                : '体感'}
          </span>
        </button>

        <div className="hidden h-3.5 w-px shrink-0 bg-white/12 lg:block" />
        <div className="hidden shrink-0 whitespace-nowrap px-1.5 font-mono text-slate-300 lg:block" title="桌面渲染帧率">
          {fps} <span className="text-[10px] text-slate-500">FPS</span>
        </div>
        <div className="hidden h-3.5 w-px shrink-0 bg-white/12 lg:block" />

        <button
          onClick={() => saveCurrentExperiment()}
          className="hidden shrink-0 rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white lg:inline-flex"
          title="保存当前实验记录"
        >
          <Save className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={onExportPng}
          className="hidden shrink-0 rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white lg:inline-flex"
          title="导出图像（PNG）"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          className="shrink-0 rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          title="手势与实验室设置"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={toggleFullscreen}
          className="hidden shrink-0 rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white lg:inline-flex"
          title={isFullscreen ? '退出沉浸全屏' : '进入全屏沉浸模式'}
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
        <button
          onClick={() => setRightPanelOpen(!rightPanelOpen)}
          className={`shrink-0 rounded-lg p-1.5 transition ${rightPanelOpen ? 'bg-white/10 text-purple-300' : 'text-slate-400 hover:text-white'}`}
          title="切换公式面板"
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
