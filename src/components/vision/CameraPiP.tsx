import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Camera, CameraOff, Eye, EyeOff } from 'lucide-react';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { useLabStore } from '../../store/useLabStore';
import { GestureStateMachine } from '../../vision/gestureStateMachine';
import {
  createLocalHandLandmarker,
  drawHandSkeleton,
  extractDetectedHands,
  isCameraSupported,
} from '../../vision/handTracker';
import type { AirCursorRefState } from '../viewport/Graph2DCanvas';

interface CameraPiPProps {
  airCursorRef: MutableRefObject<AirCursorRefState>;
}

/** 分类展示摄像头真实错误信息 */
function formatCameraError(err: unknown): { status: 'denied' | 'unavailable' | 'error'; message: string } {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return {
        status: 'denied',
        message: '摄像头权限被拒绝，请在浏览器地址栏点击锁图标允许摄像头后重试。',
      };
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return {
        status: 'unavailable',
        message: '未检测到可用摄像头设备，请确认摄像头已连接或未在系统中禁用。',
      };
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return {
        status: 'error',
        message: '摄像头正被其他程序占用（如微信/腾讯会议/系统相机），请关闭后重试。',
      };
    }
    if (err.name === 'SecurityError') {
      return {
        status: 'unavailable',
        message: '当前页面协议不支持摄像头，请通过 http://localhost:5173/ 访问。',
      };
    }
  }
  return {
    status: 'error',
    message: `未能启动摄像头或手势模型：${err instanceof Error ? err.message : '未知错误'}`,
  };
}

/** 等待 video 元数据就绪并确保宽高大于 0 */
function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 6000): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('摄像头画面超时未就绪'));
    }, timeoutMs);
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('loadedmetadata', onReady);
    };
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('loadedmetadata', onReady);
  });
}

/**
 * 右下角可隐藏摄像头预览窗口：
 * - 所有视频帧仅在浏览器本地处理，绝不上传服务器
 * - 实时叠加 21 点手部骨骼、识别手数与手势进度反馈
 * - 响应顶部栏与本窗的一键开关，并保护追踪循环不被单帧异常中断
 */
export function CameraPiP({ airCursorRef }: CameraPiPProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fsmRef = useRef<GestureStateMachine>(new GestureStateMachine());
  const lastDetectTsRef = useRef(0);
  const startingRef = useRef(false);

  const [detectedHandCount, setDetectedHandCount] = useState(0);
  const [loadingStage, setLoadingStage] = useState('正在申请摄像头...');
  const [livePinchStrength, setLivePinchStrength] = useState(0);
  const [liveIsDrawing, setLiveIsDrawing] = useState(false);

  const cameraStatus = useLabStore((s) => s.cameraStatus);
  const cameraError = useLabStore((s) => s.cameraError);
  const cameraDesiredActive = useLabStore((s) => s.cameraDesiredActive);
  const activeGesture = useLabStore((s) => s.activeGesture);
  const gestureLabel = useLabStore((s) => s.gestureLabel);
  const gestureProgress = useLabStore((s) => s.gestureProgress);
  const gestureSettings = useLabStore((s) => s.gestureSettings);
  const rightPanelOpen = useLabStore((s) => s.rightPanelOpen);
  const mode = useLabStore((s) => s.mode);
  const updateGestureSettings = useLabStore((s) => s.updateGestureSettings);
  const setCameraStatus = useLabStore((s) => s.setCameraStatus);
  const setCameraDesiredActive = useLabStore((s) => s.setCameraDesiredActive);

  const stopCameraInternal = useCallback(() => {
    startingRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (overlayRef.current) {
      overlayRef.current.getContext('2d')?.clearRect(0, 0, overlayRef.current.width, overlayRef.current.height);
    }
    airCursorRef.current = {
      cursor: null,
      isPinching: false,
      isDrawing: false,
      drawTrigger: useLabStore.getState().gestureSettings.airDrawTrigger,
      pinchStrength: 0,
      gesture: 'none',
      progress: 0,
    };
    fsmRef.current.reset();
    setDetectedHandCount(0);
    setLivePinchStrength(0);
    setLiveIsDrawing(false);
    setCameraStatus('idle', null);
    useLabStore.getState().setGestureTelemetry({
      activeGesture: 'none',
      gestureLabel: '摄像头已关闭',
      progress: 0,
      cooldownRemaining: 0,
      gestureFps: 0,
    });
  }, [airCursorRef, setCameraStatus]);

  const startCameraInternal = useCallback(async () => {
    if (startingRef.current || streamRef.current) return;
    if (!isCameraSupported()) {
      setCameraStatus('unavailable', '当前环境不支持摄像头 API，请确认通过 http://localhost:5173/ 访问且已连接摄像头。');
      setCameraDesiredActive(false);
      return;
    }
    startingRef.current = true;
    setCameraStatus('loading', null);
    setLoadingStage('正在请求摄像头权限...');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      // 若用户在等待授权期间已点击关闭，立即释放
      if (!useLabStore.getState().cameraDesiredActive) {
        stream.getTracks().forEach((t) => t.stop());
        startingRef.current = false;
        setCameraStatus('idle', null);
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
        setLoadingStage('正在等待摄像头画面...');
        await waitForVideoReady(video);
        if (overlayRef.current && video.videoWidth > 0 && video.videoHeight > 0) {
          overlayRef.current.width = video.videoWidth;
          overlayRef.current.height = video.videoHeight;
        }
      }

      if (!landmarkerRef.current) {
        landmarkerRef.current = await createLocalHandLandmarker((stage) => setLoadingStage(stage));
      }

      if (!useLabStore.getState().cameraDesiredActive) {
        stopCameraInternal();
        return;
      }

      startingRef.current = false;
      setCameraStatus('active', null);
      useLabStore.getState().showToast('手势追踪已开启（全部画面仅在本地处理）');
    } catch (err) {
      startingRef.current = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const { status, message } = formatCameraError(err);
      setCameraStatus(status, message);
      setCameraDesiredActive(false);
      useLabStore.getState().showToast(message);
    }
  }, [setCameraDesiredActive, setCameraStatus, stopCameraInternal]);

  // 响应来自顶部栏与本窗的统一开关状态
  useEffect(() => {
    if (cameraDesiredActive && cameraStatus === 'idle') {
      void startCameraInternal();
    } else if (!cameraDesiredActive && (cameraStatus === 'active' || cameraStatus === 'loading')) {
      stopCameraInternal();
    }
  }, [cameraDesiredActive, cameraStatus, startCameraInternal, stopCameraInternal]);

  useEffect(() => {
    if (cameraStatus !== 'active') return;
    let rafId = 0;
    let lastVideoTime = -1;
    let fpsStart = performance.now();
    let detectCount = 0;
    let lastCountEmit = 0;

    const processFrame = (now: number) => {
      const video = videoRef.current;
      const overlay = overlayRef.current;
      const landmarker = landmarkerRef.current;
      const store = useLabStore.getState();

      if (
        video &&
        landmarker &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0 &&
        video.currentTime !== lastVideoTime
      ) {
        lastVideoTime = video.currentTime;
        // 确保时间戳严格单调递增整数，防止 MediaPipe WASM 抛出时间戳错误
        const tsMs = Math.max(lastDetectTsRef.current + 1, Math.floor(now));
        lastDetectTsRef.current = tsMs;

        try {
          if (overlay && (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight)) {
            overlay.width = video.videoWidth;
            overlay.height = video.videoHeight;
          }

          const result = landmarker.detectForVideo(video, tsMs);
          const hands = extractDetectedHands(result.landmarks, result.handednesses);

          detectCount++;
          let gFps: number | undefined;
          if (now - fpsStart >= 700) {
            gFps = Math.round((detectCount * 1000) / (now - fpsStart));
            detectCount = 0;
            fpsStart = now;
          }
          if (now - lastCountEmit >= 200) {
            lastCountEmit = now;
            setDetectedHandCount(hands.length);
          }

          const out = fsmRef.current.update(hands, now, store.gestureSettings);
          const drawTrigger = store.gestureSettings.airDrawTrigger;
          const isDrawingNow = drawTrigger === 'index' ? out.isIndexDrawingPose : out.isPinching;

          airCursorRef.current = {
            cursor: out.cursor,
            isPinching: out.isPinching,
            isDrawing: isDrawingNow,
            drawTrigger,
            pinchStrength: out.pinchStrength,
            gesture: out.activeGesture,
            progress: out.progress,
          };

          if (now - lastCountEmit >= 120) {
            setLivePinchStrength(out.pinchStrength);
            setLiveIsDrawing(isDrawingNow);
          }

          store.setGestureTelemetry({
            activeGesture: out.activeGesture,
            gestureLabel: out.gestureLabel,
            progress: out.progress,
            cooldownRemaining: out.cooldownRemaining,
            gestureFps: gFps,
          });

          // FTC 模式落笔移动时直接同步拖动积分上限 x
          if (store.mode === 'ftc' && isDrawingNow && out.cursor) {
            const xMin = Math.max(-10, Math.min(-3, store.viewport.xMin));
            const xMax = Math.min(10, Math.max(4, store.viewport.xMax));
            const mapped = xMin + out.cursor.x * (xMax - xMin);
            store.setFtcX(Number(mapped.toFixed(2)));
          }

          // 实时缩放 / 旋转 / 黎曼调节
          if (out.zoomFactor && store.mode !== 'revolution') {
            store.zoomViewport(out.zoomFactor);
          }
          if (out.cameraRotationDelta && store.mode === 'revolution') {
            store.pushCameraRotationDelta(out.cameraRotationDelta.yaw, out.cameraRotationDelta.pitch);
          }
          if (out.riemannDelta && store.mode === 'riemann') {
            store.setRiemannN(store.riemannN + out.riemannDelta);
          }

          // 离散手势事件触发（绘制过程中或食指直画模式下禁止误触发握拳切模式）
          if (out.event) {
            switch (out.event.type) {
              case 'swipe_right':
                if (!isDrawingNow) store.runDerivative(store.activeFunctionId, 1);
                break;
              case 'swipe_left':
                if (!isDrawingNow) store.runIndefiniteIntegral(store.activeFunctionId, 1);
                break;
              case 'fist':
                if (!isDrawingNow && drawTrigger !== 'index' && store.mode !== 'riemann') {
                  store.setMode('riemann');
                }
                break;
              case 'open_hold':
                store.togglePaused();
                break;
              case 'thumbs_up':
                if (!store.confirmPendingSimplified()) {
                  store.showToast('已确认当前操作');
                }
                break;
              default:
                break;
            }
          }

          // 绘制骨骼叠加
          if (overlay && store.gestureSettings.showSkeleton) {
            const ctx = overlay.getContext('2d');
            if (ctx) {
              drawHandSkeleton(ctx, overlay.width, overlay.height, hands, store.gestureSettings.mirrorCamera);
            }
          } else if (overlay) {
            overlay.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
          }
        } catch (frameErr) {
          console.warn('[MediaPipe] 单帧识别异常（已跳过继续运行）：', frameErr);
        }
      }
      rafId = requestAnimationFrame(processFrame);
    };

    rafId = requestAnimationFrame(processFrame);
    return () => cancelAnimationFrame(rafId);
  }, [cameraStatus, airCursorRef]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      landmarkerRef.current?.close?.();
    };
  }, []);

  const dockRightClass = rightPanelOpen ? 'lg:right-[21.5rem]' : 'lg:right-4';
  const dockBottomClass = mode === 'ftc' ? 'lg:bottom-[7.5rem]' : 'lg:bottom-20';

  const handleToggleButton = () => {
    if (cameraStatus === 'active' || cameraStatus === 'loading') {
      setCameraDesiredActive(false);
    } else {
      setCameraStatus('idle', null);
      setCameraDesiredActive(true);
    }
  };

  // 注意：隐藏预览窗时仍保留 video 节点在 DOM 中以便继续追踪（移动端隐藏时不悬浮额外胶囊，可点顶栏「体感」开启）
  if (!gestureSettings.showCameraPiP) {
    return (
      <>
        <video ref={videoRef} playsInline muted className="hidden" />
        <button
          onClick={() => updateGestureSettings({ showCameraPiP: true })}
          className={`cv-glass fixed z-30 hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-300 transition-all duration-200 hover:border-sky-400/50 hover:text-white lg:flex ${dockRightClass} ${dockBottomClass}`}
          title="显示摄像头与手势窗"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>手势窗{cameraStatus === 'active' ? ` (${detectedHandCount}手)` : ''}</span>
        </button>
      </>
    );
  }

  return (
    <div
      className={`cv-glass fixed top-[calc(3.65rem+env(safe-area-inset-top))] right-2.5 z-30 w-36 overflow-hidden rounded-2xl transition-all duration-200 lg:top-auto lg:w-48 ${dockRightClass} ${dockBottomClass}`}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-1.5 text-[11px]">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              cameraStatus === 'active'
                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                : cameraStatus === 'loading'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-slate-500'
            }`}
          />
          <span className="font-medium text-slate-200">
            {cameraStatus === 'active'
              ? `手势追踪 · ${detectedHandCount} 手`
              : cameraStatus === 'loading'
                ? '正在启动...'
                : '摄像头未开启'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleToggleButton}
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            title={cameraStatus === 'active' ? '关闭摄像头' : '开启摄像头'}
          >
            {cameraStatus === 'active' ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={() => updateGestureSettings({ showCameraPiP: false })}
            className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            title="隐藏预览窗"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative aspect-[4/3] w-full bg-[#070b14]">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${gestureSettings.mirrorCamera ? '-scale-x-100' : ''} ${
            cameraStatus === 'active' ? 'opacity-90' : 'opacity-0'
          }`}
        />
        <canvas ref={overlayRef} width={320} height={240} className="pointer-events-none absolute inset-0 h-full w-full" />

        {cameraStatus !== 'active' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2.5 text-center">
            <Camera className={`h-5 w-5 ${cameraStatus === 'loading' ? 'text-amber-300 animate-pulse' : 'text-slate-500'}`} />
            <p className="text-[10px] leading-snug text-slate-400">
              {cameraStatus === 'loading'
                ? loadingStage
                : cameraError ?? '本地处理摄像头画面，无须上传服务器。'}
            </p>
            <button
              onClick={handleToggleButton}
              disabled={cameraStatus === 'loading'}
              className="mt-0.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-1 text-[10px] text-sky-200 hover:bg-sky-500/25 transition disabled:opacity-50"
            >
              {cameraStatus === 'loading' ? '加载中...' : cameraStatus === 'idle' ? '启用摄像头' : '重试开启'}
            </button>
          </div>
        )}

        {/* 手势状态、识别手数与实时落笔/捏合反馈条 */}
        {cameraStatus === 'active' && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-2.5 pt-4 pb-1.5">
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <span className={`truncate ${liveIsDrawing ? 'text-amber-300 font-medium' : 'text-sky-200'}`}>
                {liveIsDrawing ? '落笔绘制中' : gestureLabel}
              </span>
              <span className="shrink-0 font-mono text-[9px] text-slate-300">
                {activeGesture !== 'none' && gestureProgress > 0 && gestureProgress < 1
                  ? `${Math.round(gestureProgress * 100)}%`
                  : detectedHandCount > 0
                    ? `${detectedHandCount}手`
                    : '未见手'}
              </span>
            </div>
            {/* 捏合度或蓄力进度可视化 */}
            {gestureProgress > 0 && gestureProgress < 1 ? (
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-purple-400 transition-all duration-75"
                  style={{ width: `${Math.round(gestureProgress * 100)}%` }}
                />
              </div>
            ) : gestureSettings.airDrawTrigger === 'pinch' ? (
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className={`h-full transition-all duration-75 ${liveIsDrawing ? 'bg-amber-400 shadow-[0_0_8px_#f59e0b]' : 'bg-sky-400/80'}`}
                  style={{ width: `${Math.round(livePinchStrength * 100)}%` }}
                />
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* 空中绘制触发方式快捷切换 */}
      <div className="flex items-center gap-1 border-t border-white/10 bg-black/30 p-1 text-[10px]">
        <button
          type="button"
          data-testid="draw-trigger-pinch"
          onClick={() => updateGestureSettings({ airDrawTrigger: 'pinch' })}
          className={`flex-1 rounded-lg py-1 font-medium transition ${
            gestureSettings.airDrawTrigger === 'pinch'
              ? 'border border-amber-400/45 bg-amber-500/20 text-amber-200'
              : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
          }`}
          title="拇指与食指捏合时绘制曲线"
        >
          捏合画
        </button>
        <button
          type="button"
          data-testid="draw-trigger-index"
          onClick={() => updateGestureSettings({ airDrawTrigger: 'index' })}
          className={`flex-1 rounded-lg py-1 font-medium transition ${
            gestureSettings.airDrawTrigger === 'index'
              ? 'border border-sky-400/45 bg-sky-500/20 text-sky-100'
              : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
          }`}
          title="只伸出食指即可空中画函数，收手或张掌自动拟合"
        >
          食指直画
        </button>
      </div>
    </div>
  );
}
