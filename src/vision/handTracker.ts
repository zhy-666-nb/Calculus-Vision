import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { DetectedHandInput, HandLandmark } from './gestureStateMachine';

/** MediaPipe 21 点手部骨骼连接关系 */
export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // 拇指
  [0, 5], [5, 6], [6, 7], [7, 8],       // 食指
  [5, 9], [9, 10], [10, 11], [11, 12],  // 中指
  [9, 13], [13, 14], [14, 15], [15, 16],// 无名指
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20], // 小指
];

// 基于 Vite BASE_URL 拼接资源路径，同时兼容本地 / 与 GitHub Pages /Calculus-Vision/
const LOCAL_WASM_PATH = import.meta.env.BASE_URL + 'mediapipe/wasm';
const LOCAL_MODEL_PATH = import.meta.env.BASE_URL + 'mediapipe/hand_landmarker.task';
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm';
const CDN_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface HandLandmarkerDiagnostics {
  wasmSource: 'local' | 'cdn';
  modelSource: 'local' | 'cdn';
  delegate: 'GPU' | 'CPU';
  loadedAt: number;
}

let lastDiagnostics: HandLandmarkerDiagnostics | null = null;

export function getLastLandmarkerDiagnostics(): HandLandmarkerDiagnostics | null {
  return lastDiagnostics;
}

/**
 * 本地优先加载 MediaPipe HandLandmarker（失败时自动回退 CPU / CDN）
 */
export async function createLocalHandLandmarker(
  onProgress?: (stageText: string) => void,
): Promise<HandLandmarker> {
  let vision;
  let wasmSource: 'local' | 'cdn' = 'local';
  try {
    onProgress?.('正在加载本地 WASM 视觉引擎...');
    vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
  } catch (err) {
    console.warn('[MediaPipe] 本地 WASM 加载失败，尝试回退 CDN：', err);
    wasmSource = 'cdn';
    onProgress?.('本地 WASM 不可用，切换 CDN 加载...');
    vision = await FilesetResolver.forVisionTasks(CDN_WASM_PATH);
  }

  // 优先本地模型（CPU 在无独立 GPU 加速或浏览器禁用 WebGL delegate 时更稳定，GPU 先尝试）
  const attempts: { modelPath: string; source: 'local' | 'cdn'; delegate: 'GPU' | 'CPU' }[] = [
    { modelPath: LOCAL_MODEL_PATH, source: 'local', delegate: 'GPU' },
    { modelPath: LOCAL_MODEL_PATH, source: 'local', delegate: 'CPU' },
    { modelPath: CDN_MODEL_PATH, source: 'cdn', delegate: 'GPU' },
    { modelPath: CDN_MODEL_PATH, source: 'cdn', delegate: 'CPU' },
  ];

  let lastError: unknown;
  for (const cfg of attempts) {
    try {
      onProgress?.(`正在初始化${cfg.source === 'local' ? '本地' : '云端'}手势模型（${cfg.delegate}）...`);
      const landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: cfg.modelPath,
          delegate: cfg.delegate,
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.45,
      });
      lastDiagnostics = {
        wasmSource,
        modelSource: cfg.source,
        delegate: cfg.delegate,
        loadedAt: Date.now(),
      };
      console.info('[MediaPipe] HandLandmarker 就绪：', lastDiagnostics);
      return landmarker;
    } catch (err) {
      console.warn(`[MediaPipe] 模型加载尝试失败 (${cfg.source}/${cfg.delegate})：`, err);
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('HandLandmarker 初始化失败');
}

/**
 * 挂载轻量只读诊断接口，用于浏览器环境下验证本地 WASM + 模型可正常初始化与推理
 */
if (typeof window !== 'undefined') {
  const win = window as unknown as {
    __cvDiagnostics?: {
      testLocalHandLandmarker: () => Promise<{
        ok: boolean;
        diagnostics: HandLandmarkerDiagnostics | null;
        handCount?: number;
        error?: string;
      }>;
    };
  };
  win.__cvDiagnostics = {
    async testLocalHandLandmarker() {
      let lm: HandLandmarker | null = null;
      try {
        lm = await createLocalHandLandmarker();
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#111827';
          ctx.fillRect(0, 0, 320, 240);
        }
        const res = lm.detectForVideo(canvas, Math.max(1, Math.floor(performance.now())));
        return {
          ok: true,
          diagnostics: getLastLandmarkerDiagnostics(),
          handCount: res.landmarks?.length ?? 0,
        };
      } catch (err) {
        return {
          ok: false,
          diagnostics: getLastLandmarkerDiagnostics(),
          error: err instanceof Error ? err.message : String(err),
        };
      } finally {
        lm?.close?.();
      }
    },
  };
}

/**
 * 从检测结果提取兼容状态机的手部数据结构
 */
export function extractDetectedHands(
  landmarksList: HandLandmark[][] | undefined,
  handednesses: { categoryName?: string }[][] | undefined,
): DetectedHandInput[] {
  if (!landmarksList || landmarksList.length === 0) return [];
  return landmarksList.map((lm, idx) => ({
    landmarks: lm,
    handedness: handednesses?.[idx]?.[0]?.categoryName ?? 'Right',
  }));
}

/**
 * 在摄像头小窗叠加绘制半透明全息手部骨骼
 */
export function drawHandSkeleton(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hands: DetectedHandInput[],
  mirror: boolean,
): void {
  ctx.clearRect(0, 0, width, height);
  if (hands.length === 0) return;

  for (const hand of hands) {
    const lm = hand.landmarks;
    const toPx = (p: HandLandmark) => ({
      x: (mirror ? 1 - p.x : p.x) * width,
      y: p.y * height,
    });

    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 8;
    for (const [a, b] of HAND_CONNECTIONS) {
      const p1 = toPx(lm[a]);
      const p2 = toPx(lm[b]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    for (let i = 0; i < lm.length; i++) {
      const p = toPx(lm[i]);
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isTip ? 4.2 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = i === 8 ? '#f59e0b' : i === 4 ? '#a855f7' : '#e0f2fe';
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * 检查浏览器是否支持摄像头（无摄像头环境不抛异常）
 */
export function isCameraSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}
