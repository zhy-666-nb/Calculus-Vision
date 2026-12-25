import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TopBar } from './components/layout/TopBar';
import { LeftPanel } from './components/layout/LeftPanel';
import { RightPanel } from './components/layout/RightPanel';
import { BottomDock } from './components/layout/BottomDock';
import { SettingsModal } from './components/layout/SettingsModal';
import { Graph2DCanvas, type AirCursorRefState } from './components/viewport/Graph2DCanvas';
import { CurveLegend } from './components/viewport/CurveLegend';
import { FTCViewport } from './components/viewport/FTCViewport';
import { SolidRevolutionView } from './components/viewport/SolidRevolutionView';
import { CameraPiP } from './components/vision/CameraPiP';
import { useLabStore } from './store/useLabStore';

export function App() {
  const mode = useLabStore((s) => s.mode);
  const toastMessage = useLabStore((s) => s.toastMessage);
  const airCursorRef = useRef<AirCursorRefState>({
    cursor: null,
    isPinching: false,
    isDrawing: false,
    drawTrigger: 'pinch',
    pinchStrength: 0,
    gesture: 'none',
    progress: 0,
  });
  const exportCanvasRef = useRef<(() => string | null) | null>(null);

  // 全局键盘快捷键替代所有手势操作
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const store = useLabStore.getState();

      if (e.key === 'd' || e.key === 'D') {
        store.setToolMode('draw');
      } else if (e.key === 'v' || e.key === 'V') {
        store.setToolMode('pan');
      } else if (e.key === 'r' || e.key === 'R') {
        store.resetViewport();
      } else if (e.key === '+' || e.key === '=') {
        store.zoomViewport(0.8);
      } else if (e.key === '-') {
        store.zoomViewport(1.25);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (store.mode === 'derivative') store.setTangentAnimating(!store.isTangentAnimating);
        else if (store.mode === 'riemann') store.setRiemannAnimating(!store.isRiemannAnimating);
        else if (store.mode === 'taylor') {
          if (!store.isTaylorAnimating && store.taylorOrder >= 10) {
            store.setTaylorOrder(0);
          }
          store.setTaylorAnimating(!store.isTaylorAnimating);
        } else store.togglePaused();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        store.undoStroke();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redoStroke();
      } else if (e.key === 'Delete' || (e.shiftKey && e.key.toLowerCase() === 'c')) {
        e.preventDefault();
        store.clearAll();
      } else if (e.key === 'f' || e.key === 'F') {
        store.toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleExportPng = () => {
    let dataUrl: string | null = null;
    if (mode === 'revolution') {
      const glCanvas = document.querySelector('canvas');
      dataUrl = glCanvas ? glCanvas.toDataURL('image/png') : null;
    } else {
      dataUrl = exportCanvasRef.current?.() ?? null;
    }
    if (!dataUrl) {
      useLabStore.getState().showToast('当前视图暂不支持直接导出 PNG');
      return;
    }
    const link = document.createElement('a');
    link.download = `calculus-vision-${mode}-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
    useLabStore.getState().showToast('已导出当前高清函数图像');
  };

  return (
    <div className="cv-ambient-glow relative h-[100dvh] w-screen overflow-hidden text-slate-100">
      {/* 中央全屏数学交互空间 */}
      <main className="h-full w-full">
        {mode === 'revolution' ? (
          <SolidRevolutionView />
        ) : mode === 'ftc' ? (
          <FTCViewport />
        ) : (
          <Graph2DCanvas airCursorRef={airCursorRef} exportCanvasRef={exportCanvasRef} />
        )}
      </main>

      {/* 顶部悬浮栏 */}
      <TopBar onExportPng={handleExportPng} />

      {/* 左侧函数面板收起时的左上角曲线颜色图例 */}
      <CurveLegend />

      {/* 左侧函数与历史面板 */}
      <LeftPanel />

      {/* 右侧公式与控制面板 */}
      <RightPanel />

      {/* 底部悬浮 Dock */}
      <BottomDock />

      {/* 右下角摄像头与手部骨骼预览窗 */}
      <CameraPiP airCursorRef={airCursorRef} />

      {/* 设置与手势速查弹窗 */}
      <SettingsModal onExportPng={handleExportPng} />

      {/* 柔和状态提示 Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            className="cv-glass-strong pointer-events-none fixed top-16 left-1/2 z-40 -translate-x-1/2 rounded-full border border-sky-400/35 px-4 py-1.5 text-xs text-sky-100"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
