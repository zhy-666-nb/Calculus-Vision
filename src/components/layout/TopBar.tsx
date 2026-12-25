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
  integral: '不定积分',
  riemann: '黎曼和',
  ftc: '微积分基本定理',
  revolution: '3D 旋转体',
};

interface TopBarProps {
  onExportPng: () => void;
}

/**
 * 顶部状态栏：项目名称、当前模式、摄像头状态、FPS、设置与快捷操作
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
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 py-3">
      {/* 左侧品牌与面板开关 */}
      <div className="cv-glass pointer-events-auto flex items-center gap-2.5 rounded-2xl px-3.5 py-2">
        <button
          onClick={() => setLeftPanelOpen(!leftPanelOpen)}
          className={`rounded-lg p-1.5 transition ${leftPanelOpen ? 'bg-white/10 text-sky-300' : 'text-slate-400 hover:text-white'}`}
          title="切换左侧函数面板"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/30 via-purple-500/30 to-amber-500/20 border border-white/15">
            <Sparkles className="h-4 w-4 text-sky-300" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-wide text-slate-100">Calculus Vision</div>
            <div className="text-[10px] text-slate-400">空间数学实验室</div>
          </div>
        </div>
        <div className="mx-1 h-4 w-px bg-white/12" />
        <span className="rounded-full border border-sky-400/30 bg-sky-500/12 px-2.5 py-0.5 text-[11px] font-medium text-sky-200">
          {MODE_LABELS[mode]}
        </span>
      </div>

      {/* 右侧状态遥测与功能按钮 */}
      <div className="cv-glass pointer-events-auto flex items-center gap-2 rounded-2xl px-3 py-1.5 text-[11px]">
        <button
          type="button"
          data-testid="btn-toggle-camera"
          onClick={toggleCameraDesired}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 font-medium transition ${
            cameraStatus === 'active'
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.28)] hover:bg-emerald-500/30'
              : cameraStatus === 'loading' || cameraDesiredActive
                ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-sky-400/45 bg-sky-500/20 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.22)] hover:bg-sky-500/30'
          }`}
          title={cameraStatus === 'active' ? '点击关闭摄像头体感追踪' : '点击开启本地摄像头体感追踪'}
        >
          {cameraStatus === 'active' && (
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
          )}
          <Camera className={`h-3.5 w-3.5 ${cameraStatus === 'active' ? 'text-emerald-300' : cameraStatus === 'loading' ? 'text-amber-300' : 'text-sky-300'}`} />
          <span>
            {cameraStatus === 'active'
              ? `体感追踪中 · ${gestureFps || 30} FPS`
              : cameraStatus === 'loading'
                ? '正在启动体感...'
                : cameraStatus === 'denied'
                  ? '重试摄像头体感'
                  : '开启摄像头体感'}
          </span>
        </button>
        <div className="h-3.5 w-px bg-white/12" />
        <div className="px-1.5 font-mono text-slate-300" title="桌面渲染帧率">
          {fps} <span className="text-[10px] text-slate-500">FPS</span>
        </div>
        <div className="h-3.5 w-px bg-white/12" />

        <button
          onClick={() => saveCurrentExperiment()}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          title="保存当前实验记录"
        >
          <Save className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={onExportPng}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          title="导出图像（PNG）"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          title="手势与实验室设置"
        >
          <Settings className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={toggleFullscreen}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white transition"
          title={isFullscreen ? '退出沉浸全屏' : '进入全屏沉浸模式'}
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </button>
        <button
          onClick={() => setRightPanelOpen(!rightPanelOpen)}
          className={`rounded-lg p-1.5 transition ${rightPanelOpen ? 'bg-white/10 text-purple-300' : 'text-slate-400 hover:text-white'}`}
          title="切换右侧公式面板"
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
