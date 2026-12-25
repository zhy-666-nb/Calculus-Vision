/**
 * Calculus Vision 核心类型定义
 */

export type LabMode =
  | 'explore'     // 函数探索与手绘拟合
  | 'derivative'  // 求导与切线几何动画 / 高阶导数
  | 'taylor'      // 泰勒展开与局部多项式逼近
  | 'integral'    // 不定积分与原函数族
  | 'riemann'     // 定积分与黎曼和
  | 'ftc'         // 微积分基本定理
  | 'revolution'; // 三维旋转体可视化

export type DerivativeSubView = 'tangent' | 'higher';

export type ToolMode = 'pan' | 'draw' | 'tangent' | 'bounds' | 'taylorCenter';

export type RiemannMethod = 'left' | 'right' | 'midpoint';

export type RevolutionAxis = 'x' | 'y';

export type RevolutionMethod = 'disk' | 'washer' | 'shell';

export interface Point2D {
  x: number;
  y: number;
}

export interface Viewport2D {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface DiscontinuityPoint {
  x: number;
  type: 'pole' | 'jump' | 'hole' | 'boundary';
  note?: string;
}

export interface SampledCurve {
  segments: Point2D[][];
  asymptotes: number[];
  discontinuities: DiscontinuityPoint[];
}

export type FunctionRole = 'primary' | 'secondary' | 'derivative' | 'integral' | 'fitted' | 'spline';

export interface MathFunctionItem {
  id: string;
  label: string;
  expression: string;
  latex: string;
  color: string;
  visible: boolean;
  role: FunctionRole;
  order?: number;         // 导数/积分阶数
  parentId?: string;      // 派生来源函数 ID
  constantC?: number;     // 不定积分常数 C
  isElementary?: boolean; // 是否初等原函数
  note?: string;
  error?: string;
  rawStroke?: Point2D[];  // 关联的手绘原始轨迹（用于对比）
  splineKnots?: Point2D[]; // 三次样条节点（当使用样条兜底时）
  createdAt: number;
}

export interface SymbolicStep {
  rule: string;
  description: string;
  latex: string;
}

export interface ExactValueInfo {
  exactLatex: string | null;
  exactText: string | null;
  decimal: string;
  isExact: boolean;
}

export interface DerivativeResult {
  sourceExpression: string;
  sourceLatex: string;
  resultExpression: string;
  resultLatex: string;
  order: number;
  steps: SymbolicStep[];
  verified: boolean;
  verificationNote: string;
  error?: string;
}

export interface HigherDerivativeItem {
  order: number;
  label: string;
  expression: string;
  latex: string;
  color: string;
  isZero: boolean;
  error?: string;
}

export interface TaylorTerm {
  order: number;
  derivativeExpr: string;
  derivativeLatex: string;
  derivativeAtCenter: number;
  coefficient: number;
  coefficientText: string;
  coefficientLatex: string;
  termLatex: string;
}

export interface TaylorResult {
  sourceExpression: string;
  sourceLatex: string;
  center: number;
  order: number;
  terms: TaylorTerm[];
  nonZeroTerms: TaylorTerm[];
  coefficients: number[];
  polynomialExpression: string;
  polynomialLatex: string;
  isValidAtCenter: boolean;
  error?: string;
  note?: string;
  maxErrorNearCenter: number;
}

export interface TaylorCurveItem {
  order: number;
  color: string;
  result: TaylorResult;
}

export interface IndefiniteIntegralResult {
  sourceExpression: string;
  sourceLatex: string;
  resultExpression: string | null; // 不含 + C 的主体表达式
  resultLatex: string;             // 含 + C 的完整 LaTeX
  order: number;
  isElementary: boolean;
  reason?: string;
  steps: SymbolicStep[];
  verified: boolean;
  verificationNote: string;
  error?: string;
}

export interface ZeroCrossing {
  x: number;
}

export interface DefiniteIntegralResult {
  a: number;
  b: number;
  direction: 1 | -1 | 0;
  signedIntegral: number;
  positiveArea: number;
  negativeArea: number;     // 带负号的值（<= 0）
  geometricArea: number;    // 实际几何面积（>= 0）
  signedExact: ExactValueInfo;
  geometricExact: ExactValueInfo;
  hasSingularity: boolean;
  singularityNote?: string;
  zeroCrossings: number[];
  errorEstimate: number;
  formulaLatex: string;
}

export interface RiemannRectangle {
  x0: number;
  x1: number;
  sampleX: number;
  height: number;
  width: number;
  isAggregated?: boolean;
  count?: number;
}

export interface RiemannResult {
  a: number;
  b: number;
  n: number;
  method: RiemannMethod;
  dx: number;
  sum: number;
  geometricSum: number;
  positiveSum: number;
  negativeSum: number;
  reference: DefiniteIntegralResult;
  absError: number;
  relError: number | null;
  rectangles: RiemannRectangle[];
  formulaLatex: string;
  isAggregatedRender: boolean;
}

export type FitModelType =
  | 'linear'
  | 'quadratic'
  | 'cubic'
  | 'quartic'
  | 'sine'
  | 'cosine'
  | 'exponential'
  | 'logarithmic'
  | 'reciprocal'
  | 'absolute'
  | 'piecewise'
  | 'spline';

export interface FitCandidate {
  type: FitModelType;
  name: string;
  expression: string;
  latex: string;
  simplifiedExpression: string | null;
  simplifiedLatex: string | null;
  simplifiedRmse: number | null;
  rmse: number;
  rSquared: number;
  bic: number;
  paramCount: number;
  params: number[];
  splineKnots?: Point2D[];
  isSimplifiedAvailable: boolean;
}

export interface FitResult {
  bestFit: FitCandidate | null;
  candidates: FitCandidate[];
  isSingleValued: boolean;
  singleValuedWarning?: string;
  isSplineFallback: boolean;
  pointCount: number;
  rawPoints: Point2D[];
  error?: string;
}

export interface RevolutionConfig {
  upperExpr: string;
  lowerExpr: string;
  a: number;
  b: number;
  axis: RevolutionAxis;
  method: RevolutionMethod;
  slices: number;
  angleDeg: number;
  showCrossSection: boolean;
  inspectSingleElement: boolean;
  selectedSliceIndex: number;
  show2DRegion: boolean;
}

export interface RevolutionSliceElement {
  position: number;       // x (绕x圆盘/圆环，绕y柱壳) 或 y (绕y圆盘/圆环，绕x柱壳)
  thickness: number;      // dx 或 dy
  outerRadius: number;    // 外半径 R
  innerRadius: number;    // 内半径 r（圆盘为 0；柱壳时为当前柱壳半径）
  height: number;         // 柱壳高度 h 或圆盘/圆环厚度
  intervalStart: number;  // 柱壳下/左端
  intervalEnd: number;    // 柱壳上/右端
  volumeContribution: number;
}

export interface RevolutionMethodSummary {
  method: RevolutionMethod;
  volume: number;
  exact: ExactValueInfo;
  formulaLatex: string;
  variable: 'x' | 'y';
  effectiveKind: 'disk' | 'washer' | 'shell';
  note?: string;
}

export interface RevolutionResult {
  axis: RevolutionAxis;
  a: number;
  b: number;
  yMin: number;
  yMax: number;
  activeMethod: RevolutionMethodSummary;
  diskOrWasherSummary: RevolutionMethodSummary;
  shellSummary: RevolutionMethodSummary;
  methodDifference: number;
  methodsConsistent: boolean;
  slices: RevolutionSliceElement[];
  hasError?: boolean;
  error?: string;
  /** 供 Three.js 构建旋转体实体的二维轮廓采样点 */
  upperSamples: Point2D[];
  lowerSamples: Point2D[];
  isDegenerateToDisk: boolean;
}

export type GestureType =
  | 'none'
  | 'point'         // 食指移动光标
  | 'pinch'         // 拇指食指捏合绘制/拖动
  | 'swipe_right'   // 张开手掌向右滑动 → 求导
  | 'swipe_left'    // 张开手掌向左滑动 → 不定积分
  | 'fist'          // 握拳 → 黎曼和可视化 / 调节矩形数
  | 'open_hold'     // 五指张开并保持 → 暂停当前动画
  | 'two_zoom_in'   // 双手拉开 → 放大
  | 'two_zoom_out'  // 双手靠近 → 缩小
  | 'thumbs_up'     // 竖起大拇指 → 确认操作
  | 'two_rotate';   // 双手旋转 → 旋转三维视角

export interface GestureEvent {
  type: GestureType;
  timestamp: number;
  label: string;
  value?: number; // 如缩放系数、旋转角度增量、握拳调 n 的增量
}

export interface GestureFrameOutput {
  activeGesture: GestureType;
  gestureLabel: string;
  cursor: Point2D | null;       // 归一化屏幕坐标 [0,1]
  isPinching: boolean;
  isIndexDrawingPose: boolean;  // 单指食指伸出（供食指直画模式使用）
  pinchStrength: number;        // 捏合接近程度 0..1
  progress: number;             // 保持/蓄力进度 0..1
  cooldownRemaining: number;    // 冷却剩余秒数
  event: GestureEvent | null;
  handedness: string[];
  cameraRotationDelta?: { yaw: number; pitch: number };
  zoomFactor?: number;
  riemannDelta?: number;
}

export interface GestureSettings {
  sensitivity: number;    // 0.5 ~ 1.5
  cooldownMs: number;     // 400 ~ 2000
  mirrorCamera: boolean;  // 镜像坐标修正
  smoothingMinCutoff: number;
  smoothingBeta: number;
  showSkeleton: boolean;
  showCameraPiP: boolean;
  airDrawTrigger: 'pinch' | 'index'; // 空中绘制触发方式：捏合绘制 / 食指直画
}

export type CameraStatus = 'idle' | 'loading' | 'active' | 'denied' | 'unavailable' | 'error';

export interface HistoryEntry {
  id: string;
  timestamp: number;
  action: string;
  detail: string;
  latex?: string;
}

export interface SavedExperiment {
  id: string;
  name: string;
  savedAt: number;
  mode: LabMode;
  functions: MathFunctionItem[];
  viewport: Viewport2D;
  riemannA: number;
  riemannB: number;
  riemannN: number;
  riemannMethod: RiemannMethod;
  revolution: RevolutionConfig;
}
