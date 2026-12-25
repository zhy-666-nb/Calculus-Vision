import { create } from 'zustand';
import type {
  CameraStatus,
  DerivativeResult,
  DerivativeSubView,
  FitCandidate,
  FitResult,
  GestureSettings,
  GestureType,
  HigherDerivativeItem,
  HistoryEntry,
  IndefiniteIntegralResult,
  LabMode,
  MathFunctionItem,
  Point2D,
  RevolutionConfig,
  RevolutionResult,
  RiemannMethod,
  RiemannResult,
  SavedExperiment,
  TaylorCurveItem,
  TaylorResult,
  ToolMode,
  Viewport2D,
} from '../types/calculus';
import { computeDerivative, computeHigherDerivatives } from '../math/derivative';
import { compileExpression } from '../math/expression';
import { computeIndefiniteIntegral } from '../math/integral';
import { toLatex } from '../math/symbolic';
import { computeTaylorExpansion, computeTaylorMultiOrders, sliceTaylorResult } from '../math/taylor';
import { computeRevolutionAsync, computeRiemannAsync, fitCurveAsync } from '../workers/mathWorkerClient';

const STORAGE_KEY = 'calculus_vision_experiments_v1';

const DEFAULT_VIEWPORT: Viewport2D = {
  xMin: -6.5,
  xMax: 6.5,
  yMin: -4.2,
  yMax: 4.2,
};

function makeId(prefix = 'fn'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function buildInitialFunctions(): MathFunctionItem[] {
  return [
    {
      id: 'fn_main',
      label: 'f(x)',
      expression: 'x^2',
      latex: toLatex('x^2'),
      color: '#38bdf8',
      visible: true,
      role: 'primary',
      createdAt: Date.now(),
    },
  ];
}

function loadSavedExperiments(): SavedExperiment[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistExperiments(items: SavedExperiment[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // 忽略存储超限错误
  }
}

export interface LabStoreState {
  // 基础视图与模式
  mode: LabMode;
  toolMode: ToolMode;
  viewport: Viewport2D;
  isFullscreen: boolean;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  settingsOpen: boolean;
  fps: number;
  isPaused: boolean;
  toastMessage: string | null;

  // 函数与选中状态
  functions: MathFunctionItem[];
  activeFunctionId: string;
  history: HistoryEntry[];

  // 手绘与拟合
  currentStroke: Point2D[];
  undoStack: Point2D[][];
  redoStack: Point2D[][];
  lastRawStroke: Point2D[];
  showRawStrokeOverlay: boolean;
  fitResult: FitResult | null;
  isFitting: boolean;

  // 求导与切线动画 / 高阶导数阶梯
  derivativeSubView: DerivativeSubView;
  derivativeOrder: number;
  derivativeResult: DerivativeResult | null;
  tangentX: number;
  secantDx: number;
  isTangentAnimating: boolean;
  showDerivativeTrace: boolean;
  showTangentOverlay: boolean;
  showHigherDerivativesOnGraph: boolean;
  selectedDerivativeOrders: number[];
  higherDerivativeMaxOrder: number;
  higherDerivatives: HigherDerivativeItem[];
  hiddenDerivativeOrders: number[];
  focusedDerivativeOrder: number | null;

  // 泰勒展开与局部逼近
  showTaylorOnGraph: boolean;
  selectedTaylorOrders: number[];
  taylorCurves: TaylorCurveItem[];
  focusedTaylorOrder: number | null;
  taylorCenter: number;
  taylorOrder: number;
  taylorResult: TaylorResult | null;
  taylorPrevResult: TaylorResult | null;
  showTaylorErrorBand: boolean;
  showTaylorPrevOrder: boolean;
  isTaylorAnimating: boolean;

  // 不定积分与原函数族
  integralOrder: number;
  integralResult: IndefiniteIntegralResult | null;
  integralConstantC: number;
  showAntiderivativeFamily: boolean;

  // 定积分与黎曼和
  riemannA: number;
  riemannB: number;
  riemannN: number;
  riemannMethod: RiemannMethod;
  riemannResult: RiemannResult | null;
  isRiemannAnimating: boolean;

  // 微积分基本定理 FTC
  ftcA: number;
  ftcX: number;

  // 三维旋转体
  revolutionConfig: RevolutionConfig;
  revolutionResult: RevolutionResult | null;
  cameraRotationDelta: { yaw: number; pitch: number; seq: number };

  // 摄像头与手势
  cameraStatus: CameraStatus;
  cameraError: string | null;
  cameraDesiredActive: boolean;
  gestureFps: number;
  activeGesture: GestureType;
  gestureLabel: string;
  gestureProgress: number;
  gestureCooldown: number;
  gestureSettings: GestureSettings;

  // 实验存档
  savedExperiments: SavedExperiment[];

  // 操作方法
  setMode: (mode: LabMode) => void;
  setToolMode: (tool: ToolMode) => void;
  setViewport: (vp: Viewport2D) => void;
  zoomViewport: (factor: number, centerX?: number, centerY?: number) => void;
  resetViewport: () => void;
  toggleFullscreen: () => void;
  setLeftPanelOpen: (open: boolean) => void;
  setRightPanelOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setFps: (fps: number) => void;
  togglePaused: () => void;
  showToast: (msg: string | null) => void;

  // 函数操作
  addFunction: (expression: string, role?: MathFunctionItem['role'], label?: string) => MathFunctionItem;
  updateFunctionExpression: (id: string, expression: string) => void;
  toggleFunctionVisible: (id: string) => void;
  removeFunction: (id: string) => void;
  setActiveFunctionId: (id: string) => void;
  clearNonPrimaryFunctions: () => void;
  clearAll: () => void;

  // 手绘与拟合操作
  setCurrentStroke: (pts: Point2D[]) => void;
  commitStrokeAndFit: (pts: Point2D[]) => Promise<void>;
  undoStroke: () => void;
  redoStroke: () => void;
  clearStrokes: () => void;
  toggleRawStrokeOverlay: () => void;
  applyFitCandidate: (candidate: FitCandidate, useSimplified?: boolean) => void;
  confirmPendingSimplified: () => boolean;

  // 求导与动画 / 高阶导数
  runDerivative: (sourceId?: string, order?: number) => void;
  setTangentX: (x: number) => void;
  setSecantDx: (dx: number) => void;
  setTangentAnimating: (running: boolean) => void;
  setShowDerivativeTrace: (show: boolean) => void;
  setShowTangentOverlay: (show: boolean) => void;
  setDerivativeSubView: (view: DerivativeSubView) => void;
  setShowHigherDerivativesOnGraph: (show: boolean) => void;
  toggleDerivativeOrderSelection: (order: number) => void;
  setSelectedDerivativeOrders: (orders: number[]) => void;
  setHigherDerivativeMaxOrder: (n: number) => void;
  toggleDerivativeOrderVisible: (order: number) => void;
  setFocusedDerivativeOrder: (order: number | null) => void;
  refreshHigherDerivatives: () => void;

  // 泰勒展开
  setShowTaylorOnGraph: (show: boolean) => void;
  toggleTaylorOrderSelection: (order: number) => void;
  setSelectedTaylorOrders: (orders: number[]) => void;
  setFocusedTaylorOrder: (order: number | null) => void;
  setTaylorCenter: (x0: number) => void;
  setTaylorOrder: (n: number) => void;
  setShowTaylorErrorBand: (show: boolean) => void;
  setShowTaylorPrevOrder: (show: boolean) => void;
  setTaylorAnimating: (running: boolean) => void;
  refreshTaylor: () => void;
  clearOverlayLayers: () => void;

  // 不定积分
  runIndefiniteIntegral: (sourceId?: string, order?: number) => void;
  setIntegralConstantC: (c: number) => void;
  setShowAntiderivativeFamily: (show: boolean) => void;

  // 黎曼和与定积分
  setRiemannBounds: (a: number, b: number) => void;
  setRiemannN: (n: number) => void;
  setRiemannMethod: (m: RiemannMethod) => void;
  setRiemannAnimating: (running: boolean) => void;
  refreshRiemann: () => Promise<void>;

  // FTC
  setFtcA: (a: number) => void;
  setFtcX: (x: number) => void;

  // 三维旋转体
  updateRevolutionConfig: (partial: Partial<RevolutionConfig>) => void;
  refreshRevolution: () => Promise<void>;
  pushCameraRotationDelta: (yaw: number, pitch: number) => void;

  // 手势状态
  setCameraStatus: (status: CameraStatus, error?: string | null) => void;
  setCameraDesiredActive: (active: boolean) => void;
  toggleCameraDesired: () => void;
  setGestureTelemetry: (info: {
    activeGesture: GestureType;
    gestureLabel: string;
    progress: number;
    cooldownRemaining: number;
    gestureFps?: number;
  }) => void;
  updateGestureSettings: (partial: Partial<GestureSettings>) => void;

  // 实验保存/恢复
  saveCurrentExperiment: (name?: string) => void;
  loadExperiment: (id: string) => void;
  deleteExperiment: (id: string) => void;
}

const ROLE_COLORS: Record<MathFunctionItem['role'], string> = {
  primary: '#38bdf8',
  secondary: '#34d399',
  derivative: '#a855f7',
  integral: '#f59e0b',
  fitted: '#22d3ee',
  spline: '#60a5fa',
};

let toastTimer: number | null = null;

/** 检测是否处于移动端/窄屏视口（< 1024px 默认收起侧栏，保证打开即全屏纯净画布） */
function isCompactViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 1024;
}

export const useLabStore = create<LabStoreState>((set, get) => ({
  mode: 'explore',
  toolMode: 'pan',
  viewport: { ...DEFAULT_VIEWPORT },
  isFullscreen: false,
  leftPanelOpen: !isCompactViewport(),
  rightPanelOpen: !isCompactViewport(),
  settingsOpen: false,
  fps: 60,
  isPaused: false,
  toastMessage: null,

  functions: buildInitialFunctions(),
  activeFunctionId: 'fn_main',
  history: [
    {
      id: makeId('hist'),
      timestamp: Date.now(),
      action: '初始化实验室',
      detail: '已载入默认示例函数 f(x) = x²，支持直接编辑或空中绘制',
      latex: 'f(x) = x^2',
    },
  ],

  currentStroke: [],
  undoStack: [],
  redoStack: [],
  lastRawStroke: [],
  showRawStrokeOverlay: true,
  fitResult: null,
  isFitting: false,

  derivativeSubView: 'tangent',
  derivativeOrder: 1,
  derivativeResult: null,
  tangentX: 1.0,
  secantDx: 1.4,
  isTangentAnimating: false,
  showDerivativeTrace: true,
  showTangentOverlay: false,
  showHigherDerivativesOnGraph: false,
  selectedDerivativeOrders: [1, 2, 3],
  higherDerivativeMaxOrder: 3,
  higherDerivatives: [],
  hiddenDerivativeOrders: [],
  focusedDerivativeOrder: null,

  showTaylorOnGraph: false,
  selectedTaylorOrders: [5],
  taylorCurves: [],
  focusedTaylorOrder: null,
  taylorCenter: 0,
  taylorOrder: 5,
  taylorResult: null,
  taylorPrevResult: null,
  showTaylorErrorBand: true,
  showTaylorPrevOrder: false,
  isTaylorAnimating: false,

  integralOrder: 1,
  integralResult: null,
  integralConstantC: 0,
  showAntiderivativeFamily: false,

  riemannA: 0,
  riemannB: 1,
  riemannN: 12,
  riemannMethod: 'midpoint',
  riemannResult: null,
  isRiemannAnimating: false,

  ftcA: 0,
  ftcX: 1.5,

  revolutionConfig: {
    upperExpr: 'x',
    lowerExpr: '0',
    a: 0,
    b: 1,
    axis: 'x',
    method: 'disk',
    slices: 18,
    angleDeg: 360,
    showCrossSection: false,
    inspectSingleElement: false,
    selectedSliceIndex: 9,
    show2DRegion: true,
  },
  revolutionResult: null,
  cameraRotationDelta: { yaw: 0, pitch: 0, seq: 0 },

  cameraStatus: 'idle',
  cameraError: null,
  cameraDesiredActive: false,
  gestureFps: 0,
  activeGesture: 'none',
  gestureLabel: '未启用手势追踪',
  gestureProgress: 0,
  gestureCooldown: 0,
  gestureSettings: {
    sensitivity: 1.0,
    cooldownMs: 900,
    mirrorCamera: true,
    smoothingMinCutoff: 1.35,
    smoothingBeta: 0.045,
    showSkeleton: true,
    showCameraPiP: !isCompactViewport(),
    airDrawTrigger: 'pinch',
  },

  savedExperiments: loadSavedExperiments(),

  setMode: (mode) => {
    set({ mode });
    if (mode === 'riemann') {
      void get().refreshRiemann();
      set({ toolMode: 'bounds' });
    } else if (mode === 'derivative') {
      set({ toolMode: 'tangent' });
      if (get().derivativeSubView === 'higher') {
        if (get().selectedDerivativeOrders.length === 0) {
          set({ selectedDerivativeOrders: [1, 2, 3], higherDerivativeMaxOrder: 3 });
        }
        set({ showHigherDerivativesOnGraph: true });
        get().refreshHigherDerivatives();
      } else if (!get().derivativeResult) {
        get().runDerivative(get().activeFunctionId, 1);
      }
    } else if (mode === 'taylor') {
      set({ toolMode: 'pan', showTaylorOnGraph: true });
      if (get().selectedTaylorOrders.length === 0) {
        set({ selectedTaylorOrders: [get().taylorOrder] });
      }
      get().refreshTaylor();
    } else if (mode === 'integral') {
      if (!get().integralResult) get().runIndefiniteIntegral(get().activeFunctionId, 1);
      set({ toolMode: 'pan' });
    } else if (mode === 'ftc') {
      // 基本定理双联视图自动收起侧栏获得最大视野，用户可随时手动展开
      set({ leftPanelOpen: false, rightPanelOpen: false });
    } else if (mode === 'revolution') {
      void get().refreshRevolution();
    } else if (mode === 'explore') {
      set({ toolMode: 'pan' });
    }
  },

  setToolMode: (toolMode) => set({ toolMode }),

  setViewport: (viewport) => set({ viewport }),

  zoomViewport: (factor, centerX, centerY) => {
    const vp = get().viewport;
    const cx = centerX ?? (vp.xMin + vp.xMax) * 0.5;
    const cy = centerY ?? (vp.yMin + vp.yMax) * 0.5;
    const halfW = Math.max(0.25, Math.min(200, ((vp.xMax - vp.xMin) * 0.5) * factor));
    const halfH = Math.max(0.2, Math.min(150, ((vp.yMax - vp.yMin) * 0.5) * factor));
    set({
      viewport: {
        xMin: cx - halfW,
        xMax: cx + halfW,
        yMin: cy - halfH,
        yMax: cy + halfH,
      },
    });
  },

  resetViewport: () => set({ viewport: { ...DEFAULT_VIEWPORT } }),

  toggleFullscreen: () => {
    const next = !get().isFullscreen;
    set({ isFullscreen: next });
    if (next) {
      set({ leftPanelOpen: false, rightPanelOpen: false });
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      set({ leftPanelOpen: true, rightPanelOpen: true });
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    }
  },

  setLeftPanelOpen: (leftPanelOpen) =>
    set((s) => ({
      leftPanelOpen,
      // 移动端互斥底部抽屉，避免两个面板叠压
      rightPanelOpen: leftPanelOpen && isCompactViewport() ? false : s.rightPanelOpen,
    })),
  setRightPanelOpen: (rightPanelOpen) =>
    set((s) => ({
      rightPanelOpen,
      leftPanelOpen: rightPanelOpen && isCompactViewport() ? false : s.leftPanelOpen,
    })),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setFps: (fps) => set({ fps }),

  togglePaused: () => {
    const next = !get().isPaused;
    set({ isPaused: next });
    if (next) {
      set({ isTangentAnimating: false, isRiemannAnimating: false, isTaylorAnimating: false });
      get().showToast('已暂停当前动画演示');
    } else {
      get().showToast('已恢复动画控制');
    }
  },

  showToast: (msg) => {
    if (toastTimer) window.clearTimeout(toastTimer);
    set({ toastMessage: msg });
    if (msg) {
      toastTimer = window.setTimeout(() => {
        set({ toastMessage: null });
        toastTimer = null;
      }, 2800);
    }
  },

  addFunction: (expression, role = 'primary', label) => {
    const compiled = compileExpression(expression);
    const count = get().functions.length;
    const names = ['f(x)', 'g(x)', 'h(x)', 'p(x)', 'q(x)'];
    const autoLabel = label ?? (names[count] ?? `f_{${count + 1}}(x)`);
    const item: MathFunctionItem = {
      id: makeId('fn'),
      label: autoLabel,
      expression: expression.trim(),
      latex: toLatex(expression.trim()),
      color: role === 'primary' && count >= 1 ? ROLE_COLORS.secondary : ROLE_COLORS[role],
      visible: true,
      role,
      error: compiled.error,
      createdAt: Date.now(),
    };
    set((state) => ({
      functions: [...state.functions, item],
      activeFunctionId: role === 'derivative' || role === 'integral' ? state.activeFunctionId : item.id,
      history: [
        {
          id: makeId('hist'),
          timestamp: Date.now(),
          action: '新增函数',
          detail: `${autoLabel} = ${item.expression}`,
          latex: `${autoLabel} = ${item.latex}`,
        },
        ...state.history,
      ].slice(0, 40),
    }));
    if (get().mode === 'riemann') void get().refreshRiemann();
    if (get().showTaylorOnGraph || get().mode === 'taylor') get().refreshTaylor();
    if (get().showHigherDerivativesOnGraph || (get().mode === 'derivative' && get().derivativeSubView === 'higher')) {
      get().refreshHigherDerivatives();
    }
    return item;
  },

  updateFunctionExpression: (id, expression) => {
    const exists = get().functions.some((f) => f.id === id);
    if (!exists) {
      get().addFunction(expression, 'primary');
      return;
    }
    const compiled = compileExpression(expression);
    set((state) => ({
      functions: state.functions.map((f) =>
        f.id === id
          ? {
              ...f,
              expression: expression.trim(),
              latex: toLatex(expression.trim()),
              error: compiled.error,
            }
          : f,
      ),
    }));
    if (id === get().activeFunctionId) {
      if (get().mode === 'riemann') void get().refreshRiemann();
      if (get().showTaylorOnGraph || get().mode === 'taylor') get().refreshTaylor();
      if (get().showHigherDerivativesOnGraph || (get().mode === 'derivative' && get().derivativeSubView === 'higher')) {
        get().refreshHigherDerivatives();
      }
    }
  },

  toggleFunctionVisible: (id) =>
    set((state) => ({
      functions: state.functions.map((f) => (f.id === id ? { ...f, visible: !f.visible } : f)),
    })),

  removeFunction: (id) => {
    const remaining = get().functions.filter((f) => f.id !== id);
    if (remaining.length === 0) {
      set({
        functions: [],
        activeFunctionId: '',
        derivativeResult: null,
        higherDerivatives: [],
        showHigherDerivativesOnGraph: false,
        showTaylorOnGraph: false,
        showTangentOverlay: false,
        taylorCurves: [],
        integralResult: null,
        riemannResult: null,
        taylorResult: null,
        taylorPrevResult: null,
      });
      return;
    }
    const nextActive = get().activeFunctionId === id ? remaining[0].id : get().activeFunctionId;
    set({ functions: remaining, activeFunctionId: nextActive });
    if (get().mode === 'riemann') void get().refreshRiemann();
    if (get().showTaylorOnGraph || get().mode === 'taylor') get().refreshTaylor();
    if (get().showHigherDerivativesOnGraph || (get().mode === 'derivative' && get().derivativeSubView === 'higher')) {
      get().refreshHigherDerivatives();
    }
  },

  setActiveFunctionId: (id) => {
    set({ activeFunctionId: id });
    if (get().mode === 'riemann') void get().refreshRiemann();
    if (get().showTaylorOnGraph || get().mode === 'taylor') get().refreshTaylor();
    if (get().showHigherDerivativesOnGraph || (get().mode === 'derivative' && get().derivativeSubView === 'higher')) {
      get().refreshHigherDerivatives();
    }
  },

  clearNonPrimaryFunctions: () => {
    const first = get().functions[0];
    if (!first) return;
    set({
      functions: [first],
      activeFunctionId: first.id,
      derivativeResult: null,
      integralResult: null,
      fitResult: null,
    });
  },

  clearAll: () => {
    set({
      functions: [],
      activeFunctionId: '',
      currentStroke: [],
      lastRawStroke: [],
      undoStack: [],
      redoStack: [],
      fitResult: null,
      isFitting: false,
      derivativeResult: null,
      showTangentOverlay: false,
      showHigherDerivativesOnGraph: false,
      higherDerivatives: [],
      hiddenDerivativeOrders: [],
      focusedDerivativeOrder: null,
      showTaylorOnGraph: false,
      taylorCurves: [],
      focusedTaylorOrder: null,
      integralResult: null,
      riemannResult: null,
      taylorResult: null,
      taylorPrevResult: null,
      isTangentAnimating: false,
      isRiemannAnimating: false,
      isTaylorAnimating: false,
    });
    get().showToast('已一键清空画布，可直接手绘或输入新函数');
  },

  setCurrentStroke: (currentStroke) => set({ currentStroke }),

  commitStrokeAndFit: async (pts) => {
    if (pts.length < 4) {
      set({ currentStroke: [] });
      return;
    }
    const prevStroke = get().lastRawStroke;
    set({
      currentStroke: [],
      undoStack: prevStroke.length > 0 ? [...get().undoStack, prevStroke].slice(-15) : get().undoStack,
      redoStack: [],
      lastRawStroke: pts,
      isFitting: true,
    });

    const fit = await fitCurveAsync(pts);
    set({ fitResult: fit, isFitting: false });

    if (fit.bestFit) {
      get().applyFitCandidate(fit.bestFit, false);
      if (!fit.isSingleValued && fit.singleValuedWarning) {
        get().showToast('提示：轨迹存在折返，不满足单值函数竖直检验');
      } else if (fit.isSplineFallback) {
        get().showToast('未匹配常见初等函数，已采用三次自然样条插值');
      } else if (fit.bestFit.isSimplifiedAvailable) {
        get().showToast(`已拟合为 ${fit.bestFit.name}，可一键确认智能简化`);
      } else {
        get().showToast(`已拟合为 ${fit.bestFit.name}`);
      }
    } else if (fit.error) {
      get().showToast(fit.error);
    }
  },

  undoStroke: () => {
    const { undoStack, lastRawStroke, redoStack } = get();
    if (undoStack.length === 0 && lastRawStroke.length === 0) return;
    if (undoStack.length === 0) {
      set({ lastRawStroke: [], redoStack: lastRawStroke.length > 0 ? [...redoStack, lastRawStroke] : redoStack, fitResult: null });
      get().showToast('已撤销当前手绘轨迹');
      return;
    }
    const nextRaw = undoStack[undoStack.length - 1];
    set({
      undoStack: undoStack.slice(0, -1),
      redoStack: lastRawStroke.length > 0 ? [...redoStack, lastRawStroke] : redoStack,
      lastRawStroke: nextRaw,
    });
    void fitCurveAsync(nextRaw).then((fit) => set({ fitResult: fit }));
  },

  redoStroke: () => {
    const { redoStack, lastRawStroke, undoStack } = get();
    if (redoStack.length === 0) return;
    const nextRaw = redoStack[redoStack.length - 1];
    set({
      redoStack: redoStack.slice(0, -1),
      undoStack: lastRawStroke.length > 0 ? [...undoStack, lastRawStroke] : undoStack,
      lastRawStroke: nextRaw,
    });
    void fitCurveAsync(nextRaw).then((fit) => set({ fitResult: fit }));
  },

  clearStrokes: () => {
    set({
      currentStroke: [],
      lastRawStroke: [],
      undoStack: [],
      redoStack: [],
      fitResult: null,
    });
    get().showToast('已清空绘制轨迹');
  },

  toggleRawStrokeOverlay: () => set((s) => ({ showRawStrokeOverlay: !s.showRawStrokeOverlay })),

  applyFitCandidate: (candidate, useSimplified = false) => {
    const expr = useSimplified && candidate.simplifiedExpression ? candidate.simplifiedExpression : candidate.expression;
    const latex = useSimplified && candidate.simplifiedLatex ? candidate.simplifiedLatex : candidate.latex;
    const role: MathFunctionItem['role'] = candidate.type === 'spline' ? 'spline' : 'fitted';
    const rawStroke = get().lastRawStroke;

    // 更新或替换已有 fitted 函数，保持列表清爽
    const existing = get().functions.find((f) => f.role === 'fitted' || f.role === 'spline');
    if (existing) {
      set((state) => ({
        functions: state.functions.map((f) =>
          f.id === existing.id
            ? {
                ...f,
                label: 'f̃(x)',
                expression: expr,
                latex,
                color: ROLE_COLORS[role],
                role,
                visible: true,
                rawStroke,
                splineKnots: candidate.splineKnots,
                error: role === 'spline' ? undefined : compileExpression(expr).error,
              }
            : f,
        ),
        activeFunctionId: existing.id,
        history: [
          {
            id: makeId('hist'),
            timestamp: Date.now(),
            action: useSimplified ? '确认简化函数' : '曲线智能拟合',
            detail: `${candidate.name}：${expr}`,
            latex: `\\tilde{f}(x) = ${latex}`,
          },
          ...state.history,
        ].slice(0, 40),
      }));
    } else {
      const item: MathFunctionItem = {
        id: makeId('fit'),
        label: 'f̃(x)',
        expression: expr,
        latex,
        color: ROLE_COLORS[role],
        visible: true,
        role,
        rawStroke,
        splineKnots: candidate.splineKnots,
        error: role === 'spline' ? undefined : compileExpression(expr).error,
        createdAt: Date.now(),
      };
      set((state) => ({
        functions: [...state.functions, item],
        activeFunctionId: item.id,
        history: [
          {
            id: makeId('hist'),
            timestamp: Date.now(),
            action: useSimplified ? '确认简化函数' : '曲线智能拟合',
            detail: `${candidate.name}：${expr}`,
            latex: `\\tilde{f}(x) = ${latex}`,
          },
          ...state.history,
        ].slice(0, 40),
      }));
    }
  },

  confirmPendingSimplified: () => {
    const best = get().fitResult?.bestFit;
    if (best && best.isSimplifiedAvailable && best.simplifiedExpression) {
      get().applyFitCandidate(best, true);
      get().showToast(`已简化为 ${best.simplifiedExpression}`);
      return true;
    }
    return false;
  },

  runDerivative: (sourceId, explicitOrder) => {
    const targetId = sourceId ?? get().activeFunctionId;
    const fn = get().functions.find((f) => f.id === targetId) ?? get().functions[0];
    if (!fn || fn.role === 'spline') {
      get().showToast('请选择一个初等或分段解析函数再求导');
      return;
    }
    // 支持连续求导：若对当前导函数再次求导则自动升阶
    const baseOrder = explicitOrder ?? (fn.role === 'derivative' ? 1 : get().derivativeOrder);
    const res = computeDerivative(fn.expression, baseOrder);
    set({
      derivativeOrder: baseOrder,
      derivativeResult: res,
      mode: 'derivative',
      toolMode: 'tangent',
    });

    if (res.error) {
      get().showToast(res.error);
      return;
    }

    const totalOrder = (fn.role === 'derivative' ? fn.order ?? 1 : 0) + baseOrder;
    const primeLabel = totalOrder <= 3 ? `f${"'".repeat(totalOrder)}(x)` : `f^{(${totalOrder})}(x)`;
    const existing = get().functions.find((f) => f.role === 'derivative' && f.parentId === fn.id && f.order === totalOrder);

    if (!existing) {
      const dItem: MathFunctionItem = {
        id: makeId('der'),
        label: primeLabel,
        expression: res.resultExpression,
        latex: res.resultLatex,
        color: ROLE_COLORS.derivative,
        visible: true,
        role: 'derivative',
        order: totalOrder,
        parentId: fn.id,
        error: compileExpression(res.resultExpression).error,
        createdAt: Date.now(),
      };
      set((state) => ({
        functions: [...state.functions.filter((f) => !(f.role === 'derivative' && f.order === totalOrder && f.parentId === fn.id)), dItem],
        history: [
          {
            id: makeId('hist'),
            timestamp: Date.now(),
            action: `${totalOrder} 阶求导`,
            detail: `${fn.expression} → ${res.resultExpression}`,
            latex: `${primeLabel} = ${res.resultLatex}`,
          },
          ...state.history,
        ].slice(0, 40),
      }));
    }
    get().showToast(`已计算 ${primeLabel} = ${res.resultExpression}`);
  },

  setTangentX: (tangentX) => set({ tangentX }),
  setSecantDx: (secantDx) => set({ secantDx: Math.max(0.005, Math.min(4, secantDx)) }),
  setTangentAnimating: (isTangentAnimating) => set({ isTangentAnimating, isPaused: false }),
  setShowDerivativeTrace: (showDerivativeTrace) => set({ showDerivativeTrace }),
  setShowTangentOverlay: (showTangentOverlay) => set({ showTangentOverlay }),

  setDerivativeSubView: (derivativeSubView) => {
    set({ derivativeSubView });
    if (derivativeSubView === 'higher') {
      if (get().selectedDerivativeOrders.length === 0) {
        set({ selectedDerivativeOrders: [1, 2, 3], higherDerivativeMaxOrder: 3 });
      }
      set({ showHigherDerivativesOnGraph: true });
      get().refreshHigherDerivatives();
    }
  },

  setShowHigherDerivativesOnGraph: (show) => {
    if (show) {
      const cur = get().selectedDerivativeOrders;
      const nextOrders = cur.length > 0 ? cur : [1, 2, 3];
      set({
        showHigherDerivativesOnGraph: true,
        selectedDerivativeOrders: nextOrders,
        higherDerivativeMaxOrder: Math.max(...nextOrders),
      });
      get().refreshHigherDerivatives();
    } else {
      set({ showHigherDerivativesOnGraph: false, focusedDerivativeOrder: null });
    }
  },

  toggleDerivativeOrderSelection: (order) => {
    const safeOrder = Math.max(1, Math.min(8, Math.round(order)));
    const cur = get().selectedDerivativeOrders;
    const exists = cur.includes(safeOrder);
    const next = exists
      ? cur.filter((o) => o !== safeOrder)
      : [...cur, safeOrder].sort((a, b) => a - b);

    if (next.length === 0) {
      set({
        selectedDerivativeOrders: [],
        showHigherDerivativesOnGraph: false,
        focusedDerivativeOrder: null,
        higherDerivatives: [],
      });
      return;
    }

    set((s) => ({
      selectedDerivativeOrders: next,
      showHigherDerivativesOnGraph: true,
      higherDerivativeMaxOrder: Math.max(...next),
      hiddenDerivativeOrders: s.hiddenDerivativeOrders.filter((o) => o !== safeOrder),
      focusedDerivativeOrder: exists && s.focusedDerivativeOrder === safeOrder ? null : s.focusedDerivativeOrder,
    }));
    get().refreshHigherDerivatives();
  },

  setSelectedDerivativeOrders: (orders) => {
    const next = Array.from(
      new Set(orders.map((n) => Math.round(n)).filter((n) => Number.isFinite(n) && n >= 1 && n <= 8)),
    ).sort((a, b) => a - b);
    if (next.length === 0) {
      set({
        selectedDerivativeOrders: [],
        showHigherDerivativesOnGraph: false,
        focusedDerivativeOrder: null,
        higherDerivatives: [],
      });
      return;
    }
    set((s) => ({
      selectedDerivativeOrders: next,
      showHigherDerivativesOnGraph: true,
      higherDerivativeMaxOrder: Math.max(...next),
      hiddenDerivativeOrders: s.hiddenDerivativeOrders.filter((o) => !next.includes(o)),
      focusedDerivativeOrder: s.focusedDerivativeOrder && !next.includes(s.focusedDerivativeOrder) ? null : s.focusedDerivativeOrder,
    }));
    get().refreshHigherDerivatives();
  },

  setHigherDerivativeMaxOrder: (n) => {
    const safeN = Math.max(1, Math.min(8, Math.round(n)));
    const orders = Array.from({ length: safeN }, (_, i) => i + 1);
    get().setSelectedDerivativeOrders(orders);
  },

  toggleDerivativeOrderVisible: (order) =>
    set((s) => {
      const exists = s.hiddenDerivativeOrders.includes(order);
      return {
        hiddenDerivativeOrders: exists
          ? s.hiddenDerivativeOrders.filter((o) => o !== order)
          : [...s.hiddenDerivativeOrders, order],
        focusedDerivativeOrder: !exists && s.focusedDerivativeOrder === order ? null : s.focusedDerivativeOrder,
      };
    }),

  setFocusedDerivativeOrder: (order) =>
    set((s) => ({
      focusedDerivativeOrder: s.focusedDerivativeOrder === order ? null : order,
    })),

  refreshHigherDerivatives: () => {
    const { functions, activeFunctionId, selectedDerivativeOrders } = get();
    if (selectedDerivativeOrders.length === 0) {
      set({ higherDerivatives: [] });
      return;
    }
    const fn = functions.find((f) => f.id === activeFunctionId) ?? functions[0];
    if (!fn || fn.role === 'spline' || !fn.expression.trim() || fn.error) {
      set({ higherDerivatives: [] });
      return;
    }
    const maxOrder = Math.max(...selectedDerivativeOrders);
    const items = computeHigherDerivatives(fn.expression, maxOrder);
    set({ higherDerivatives: items, higherDerivativeMaxOrder: maxOrder });
  },

  setShowTaylorOnGraph: (show) => {
    if (show) {
      const cur = get().selectedTaylorOrders;
      const nextOrders = cur.length > 0 ? cur : [get().taylorOrder || 5];
      set({
        showTaylorOnGraph: true,
        selectedTaylorOrders: nextOrders,
        taylorOrder: Math.max(...nextOrders),
      });
      get().refreshTaylor();
    } else {
      set({ showTaylorOnGraph: false, focusedTaylorOrder: null, isTaylorAnimating: false });
    }
  },

  toggleTaylorOrderSelection: (order) => {
    const safeOrder = Math.max(0, Math.min(12, Math.round(order)));
    const cur = get().selectedTaylorOrders;
    const exists = cur.includes(safeOrder);
    const next = exists
      ? cur.filter((o) => o !== safeOrder)
      : [...cur, safeOrder].sort((a, b) => a - b);

    if (next.length === 0) {
      set({
        selectedTaylorOrders: [],
        showTaylorOnGraph: false,
        focusedTaylorOrder: null,
        taylorCurves: [],
        taylorResult: null,
        taylorPrevResult: null,
        isTaylorAnimating: false,
      });
      return;
    }

    set((s) => ({
      selectedTaylorOrders: next,
      showTaylorOnGraph: true,
      taylorOrder: Math.max(...next),
      focusedTaylorOrder: exists && s.focusedTaylorOrder === safeOrder ? null : s.focusedTaylorOrder,
    }));
    get().refreshTaylor();
  },

  setSelectedTaylorOrders: (orders) => {
    const next = Array.from(
      new Set(orders.map((n) => Math.round(n)).filter((n) => Number.isFinite(n) && n >= 0 && n <= 12)),
    ).sort((a, b) => a - b);
    if (next.length === 0) {
      set({
        selectedTaylorOrders: [],
        showTaylorOnGraph: false,
        focusedTaylorOrder: null,
        taylorCurves: [],
        taylorResult: null,
        taylorPrevResult: null,
        isTaylorAnimating: false,
      });
      return;
    }
    set((s) => ({
      selectedTaylorOrders: next,
      showTaylorOnGraph: true,
      taylorOrder: Math.max(...next),
      focusedTaylorOrder: s.focusedTaylorOrder !== null && !next.includes(s.focusedTaylorOrder) ? null : s.focusedTaylorOrder,
    }));
    get().refreshTaylor();
  },

  setFocusedTaylorOrder: (order) => {
    const nextFocus = get().focusedTaylorOrder === order ? null : order;
    set({ focusedTaylorOrder: nextFocus });
    const curves = get().taylorCurves;
    if (curves.length > 0) {
      const target = nextFocus !== null
        ? curves.find((c) => c.order === nextFocus)
        : curves[curves.length - 1];
      if (target) {
        set({ taylorResult: target.result });
      }
    }
  },

  setTaylorCenter: (x0) => {
    const safeX0 = Number.isFinite(x0) ? Number(x0.toFixed(3)) : 0;
    set({ taylorCenter: safeX0 });
    get().refreshTaylor();
  },

  setTaylorOrder: (n) => {
    const safeN = Math.max(0, Math.min(12, Math.round(n)));
    set({
      taylorOrder: safeN,
      selectedTaylorOrders: [safeN],
      showTaylorOnGraph: true,
      focusedTaylorOrder: null,
    });
    get().refreshTaylor();
  },

  setShowTaylorErrorBand: (showTaylorErrorBand) => set({ showTaylorErrorBand }),
  setShowTaylorPrevOrder: (showTaylorPrevOrder) => {
    set({ showTaylorPrevOrder });
    if (showTaylorPrevOrder && get().showTaylorOnGraph) {
      get().refreshTaylor();
    }
  },
  setTaylorAnimating: (isTaylorAnimating) => set({ isTaylorAnimating, isPaused: false }),

  refreshTaylor: () => {
    const { functions, activeFunctionId, taylorCenter, selectedTaylorOrders, focusedTaylorOrder, showTaylorPrevOrder } = get();
    if (selectedTaylorOrders.length === 0) {
      set({ taylorCurves: [], taylorResult: null, taylorPrevResult: null });
      return;
    }
    const fn = functions.find((f) => f.id === activeFunctionId) ?? functions[0];
    if (!fn || fn.role === 'spline' || !fn.expression.trim() || fn.error) {
      set({ taylorCurves: [], taylorResult: null, taylorPrevResult: null });
      return;
    }
    const curves = computeTaylorMultiOrders(fn.expression, taylorCenter, selectedTaylorOrders);
    const highestCurve = curves[curves.length - 1];
    const activeCurve =
      focusedTaylorOrder !== null
        ? curves.find((c) => c.order === focusedTaylorOrder) ?? highestCurve
        : highestCurve;
    const res = activeCurve?.result ?? null;
    const prevRes =
      curves.length === 1 && showTaylorPrevOrder && res && res.order > 0 && res.isValidAtCenter
        ? computeTaylorExpansion(fn.expression, taylorCenter, res.order - 1)
        : null;
    set({
      taylorCurves: curves,
      taylorResult: res,
      taylorPrevResult: prevRes,
      taylorOrder: highestCurve ? highestCurve.order : get().taylorOrder,
    });
  },

  clearOverlayLayers: () =>
    set({
      showHigherDerivativesOnGraph: false,
      showTaylorOnGraph: false,
      showTangentOverlay: false,
      focusedDerivativeOrder: null,
      focusedTaylorOrder: null,
      isTaylorAnimating: false,
    }),

  runIndefiniteIntegral: (sourceId, explicitOrder) => {
    const targetId = sourceId ?? get().activeFunctionId;
    const fn = get().functions.find((f) => f.id === targetId) ?? get().functions[0];
    if (!fn || fn.role === 'spline') {
      get().showToast('请选择一个解析函数再求不定积分');
      return;
    }
    const order = explicitOrder ?? 1;
    const res = computeIndefiniteIntegral(fn.expression, order);
    set({
      integralOrder: order,
      integralResult: res,
      mode: 'integral',
    });

    const newItem: MathFunctionItem = {
      id: makeId('int'),
      label: order === 1 ? 'F(x)' : `F_{${order}}(x)`,
      expression: res.resultExpression ?? fn.expression,
      latex: res.resultLatex,
      color: ROLE_COLORS.integral,
      visible: true,
      role: 'integral',
      order,
      parentId: fn.id,
      constantC: get().integralConstantC,
      isElementary: res.isElementary,
      note: res.reason,
      createdAt: Date.now(),
    };

    set((state) => ({
      functions: [...state.functions.filter((f) => f.role !== 'integral'), newItem],
      history: [
        {
          id: makeId('hist'),
          timestamp: Date.now(),
          action: res.isElementary ? '符号不定积分' : '数值积分曲线',
          detail: res.isElementary
            ? `∫ (${fn.expression}) dx = ${res.resultExpression} + C`
            : res.reason ?? '非初等原函数，已使用数值积分',
          latex: res.resultLatex,
        },
        ...state.history,
      ].slice(0, 40),
    }));

    get().showToast(res.isElementary ? '已求得原函数（保留 +C）' : '无初等原函数，已生成数值积分曲线');
  },

  setIntegralConstantC: (integralConstantC) =>
    set((state) => ({
      integralConstantC,
      functions: state.functions.map((f) => (f.role === 'integral' ? { ...f, constantC: integralConstantC } : f)),
    })),

  setShowAntiderivativeFamily: (showAntiderivativeFamily) => set({ showAntiderivativeFamily }),

  setRiemannBounds: (a, b) => {
    set({ riemannA: a, riemannB: b });
    void get().refreshRiemann();
  },

  setRiemannN: (n) => {
    const safeN = Math.max(1, Math.min(10000, Math.round(n)));
    set({ riemannN: safeN });
    void get().refreshRiemann();
  },

  setRiemannMethod: (riemannMethod) => {
    set({ riemannMethod });
    void get().refreshRiemann();
  },

  setRiemannAnimating: (isRiemannAnimating) => set({ isRiemannAnimating, isPaused: false }),

  refreshRiemann: async () => {
    const { functions, activeFunctionId, riemannA, riemannB, riemannN, riemannMethod } = get();
    const fn = functions.find((f) => f.id === activeFunctionId) ?? functions[0];
    if (!fn || fn.role === 'spline') return;
    const result = await computeRiemannAsync(fn.expression, riemannA, riemannB, riemannN, riemannMethod);
    set({ riemannResult: result });
  },

  setFtcA: (ftcA) => set({ ftcA }),
  setFtcX: (ftcX) => set({ ftcX }),

  updateRevolutionConfig: (partial) => {
    set((state) => ({
      revolutionConfig: { ...state.revolutionConfig, ...partial },
    }));
    void get().refreshRevolution();
  },

  refreshRevolution: async () => {
    const result = await computeRevolutionAsync(get().revolutionConfig);
    set({ revolutionResult: result });
  },

  pushCameraRotationDelta: (yaw, pitch) =>
    set((s) => ({
      cameraRotationDelta: { yaw, pitch, seq: s.cameraRotationDelta.seq + 1 },
    })),

  setCameraStatus: (cameraStatus, error = null) => set({ cameraStatus, cameraError: error }),
  setCameraDesiredActive: (cameraDesiredActive) => set({ cameraDesiredActive }),
  toggleCameraDesired: () =>
    set((s) => {
      const next = !s.cameraDesiredActive;
      return {
        cameraDesiredActive: next,
        gestureSettings: next ? { ...s.gestureSettings, showCameraPiP: true } : s.gestureSettings,
      };
    }),

  setGestureTelemetry: ({ activeGesture, gestureLabel, progress, cooldownRemaining, gestureFps }) =>
    set((s) => ({
      activeGesture,
      gestureLabel,
      gestureProgress: progress,
      gestureCooldown: cooldownRemaining,
      gestureFps: gestureFps ?? s.gestureFps,
    })),

  updateGestureSettings: (partial) =>
    set((s) => ({
      gestureSettings: { ...s.gestureSettings, ...partial },
    })),

  saveCurrentExperiment: (name) => {
    const s = get();
    const exp: SavedExperiment = {
      id: makeId('exp'),
      name: name?.trim() || `实验记录 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`,
      savedAt: Date.now(),
      mode: s.mode,
      functions: s.functions,
      viewport: s.viewport,
      riemannA: s.riemannA,
      riemannB: s.riemannB,
      riemannN: s.riemannN,
      riemannMethod: s.riemannMethod,
      revolution: s.revolutionConfig,
    };
    const next = [exp, ...s.savedExperiments].slice(0, 20);
    persistExperiments(next);
    set({ savedExperiments: next });
    get().showToast(`已保存实验：${exp.name}`);
  },

  loadExperiment: (id) => {
    const exp = get().savedExperiments.find((e) => e.id === id);
    if (!exp) return;
    set({
      mode: exp.mode,
      functions: exp.functions,
      activeFunctionId: exp.functions[0]?.id ?? 'fn_main',
      viewport: exp.viewport,
      riemannA: exp.riemannA,
      riemannB: exp.riemannB,
      riemannN: exp.riemannN,
      riemannMethod: exp.riemannMethod,
      revolutionConfig: exp.revolution,
    });
    if (exp.mode === 'riemann') void get().refreshRiemann();
    if (exp.mode === 'revolution') void get().refreshRevolution();
    get().showToast(`已恢复实验：${exp.name}`);
  },

  deleteExperiment: (id) => {
    const next = get().savedExperiments.filter((e) => e.id !== id);
    persistExperiments(next);
    set({ savedExperiments: next });
  },
}));
