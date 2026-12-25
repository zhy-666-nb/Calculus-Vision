import { describe, expect, it } from 'vitest';
import { compileExpression } from './expression';
import { sampleFunctionSafely } from './domain';
import { computeDerivative, computeHigherDerivatives } from './derivative';
import { computeIndefiniteIntegral } from './integral';
import { computeDefiniteIntegral } from './definiteIntegral';
import { computeRiemannSum } from './riemann';
import { fitCurveFromPoints } from './curveFitter';
import { computeRevolution } from './revolution';
import { formatExactValue } from './symbolic';
import { buildFTCTable } from './ftc';
import { applyKeypadEdit, MATH_KEYPAD_KEYS } from './keypad';
import { computeTaylorExpansion, computeTaylorMultiOrders, evaluateTaylorPolynomial } from './taylor';
import { clampPanelSize } from '../hooks/useResizablePanel';
import { useLabStore } from '../store/useLabStore';
import { GestureStateMachine, type HandLandmark } from '../vision/gestureStateMachine';
import { OneEuroFilter2D } from '../vision/filters';
import { isCameraSupported } from '../vision/handTracker';
import type { GestureSettings } from '../types/calculus';

/** 构造模拟手部 21 关键点工具（用于状态机单元测试） */
function makeMockHand(
  pose: 'open' | 'fist' | 'pinch' | 'pen_pinch' | 'index_only' | 'thumbs_up',
  offsetX = 0.5,
  offsetY = 0.5,
): HandLandmark[] {
  const lm: HandLandmark[] = Array.from({ length: 21 }, () => ({ x: offsetX, y: offsetY, z: 0 }));
  // 腕部与掌心
  lm[0] = { x: offsetX, y: offsetY + 0.14, z: 0 };
  lm[5] = { x: offsetX - 0.05, y: offsetY + 0.02, z: 0 };
  lm[9] = { x: offsetX, y: offsetY, z: 0 };
  lm[13] = { x: offsetX + 0.04, y: offsetY + 0.02, z: 0 };
  lm[17] = { x: offsetX + 0.08, y: offsetY + 0.04, z: 0 };

  if (pose === 'open') {
    lm[2] = { x: offsetX - 0.07, y: offsetY + 0.08, z: 0 };
    lm[3] = { x: offsetX - 0.1, y: offsetY + 0.04, z: 0 };
    lm[4] = { x: offsetX - 0.13, y: offsetY + 0.01, z: 0 };
    // 四指伸直
    lm[6] = { x: offsetX - 0.05, y: offsetY - 0.04, z: 0 };
    lm[8] = { x: offsetX - 0.06, y: offsetY - 0.14, z: 0 };
    lm[10] = { x: offsetX, y: offsetY - 0.05, z: 0 };
    lm[12] = { x: offsetX, y: offsetY - 0.16, z: 0 };
    lm[14] = { x: offsetX + 0.04, y: offsetY - 0.04, z: 0 };
    lm[16] = { x: offsetX + 0.05, y: offsetY - 0.14, z: 0 };
    lm[18] = { x: offsetX + 0.08, y: offsetY - 0.02, z: 0 };
    lm[20] = { x: offsetX + 0.1, y: offsetY - 0.1, z: 0 };
  } else if (pose === 'fist') {
    lm[2] = { x: offsetX - 0.04, y: offsetY + 0.05, z: 0 };
    lm[3] = { x: offsetX - 0.02, y: offsetY + 0.04, z: 0 };
    lm[4] = { x: offsetX, y: offsetY + 0.04, z: 0 };
    // 四指弯曲（tip 紧贴掌心近端）
    lm[6] = { x: offsetX - 0.04, y: offsetY - 0.02, z: 0 };
    lm[8] = { x: offsetX - 0.03, y: offsetY + 0.04, z: 0 };
    lm[10] = { x: offsetX, y: offsetY - 0.03, z: 0 };
    lm[12] = { x: offsetX, y: offsetY + 0.04, z: 0 };
    lm[14] = { x: offsetX + 0.04, y: offsetY - 0.02, z: 0 };
    lm[16] = { x: offsetX + 0.03, y: offsetY + 0.04, z: 0 };
    lm[18] = { x: offsetX + 0.07, y: offsetY, z: 0 };
    lm[20] = { x: offsetX + 0.06, y: offsetY + 0.05, z: 0 };
  } else if (pose === 'pinch') {
    lm[2] = { x: offsetX - 0.06, y: offsetY + 0.05, z: 0 };
    lm[3] = { x: offsetX - 0.05, y: offsetY - 0.01, z: 0 };
    lm[4] = { x: offsetX - 0.04, y: offsetY - 0.08, z: 0 };
    lm[6] = { x: offsetX - 0.04, y: offsetY - 0.03, z: 0 };
    lm[8] = { x: offsetX - 0.04, y: offsetY - 0.085, z: 0 }; // 与拇指尖重合
    lm[10] = { x: offsetX, y: offsetY - 0.04, z: 0 };
    lm[12] = { x: offsetX, y: offsetY - 0.14, z: 0 };
    lm[14] = { x: offsetX + 0.04, y: offsetY - 0.03, z: 0 };
    lm[16] = { x: offsetX + 0.05, y: offsetY - 0.12, z: 0 };
    lm[18] = { x: offsetX + 0.08, y: offsetY - 0.01, z: 0 };
    lm[20] = { x: offsetX + 0.09, y: offsetY - 0.09, z: 0 };
  } else if (pose === 'pen_pinch') {
    // 拿笔式捏合：中/无名/小指自然弯曲，但食指与拇指在前方对捏（不得误判为握拳）
    lm[2] = { x: offsetX - 0.05, y: offsetY + 0.04, z: 0 };
    lm[3] = { x: offsetX - 0.04, y: offsetY - 0.02, z: 0 };
    lm[4] = { x: offsetX - 0.03, y: offsetY - 0.06, z: 0 };
    lm[6] = { x: offsetX - 0.04, y: offsetY - 0.03, z: 0 };
    lm[8] = { x: offsetX - 0.032, y: offsetY - 0.068, z: 0 };
    lm[10] = { x: offsetX, y: offsetY - 0.03, z: 0 };
    lm[12] = { x: offsetX, y: offsetY + 0.04, z: 0 };
    lm[14] = { x: offsetX + 0.04, y: offsetY - 0.02, z: 0 };
    lm[16] = { x: offsetX + 0.03, y: offsetY + 0.04, z: 0 };
    lm[18] = { x: offsetX + 0.07, y: offsetY, z: 0 };
    lm[20] = { x: offsetX + 0.06, y: offsetY + 0.05, z: 0 };
  } else if (pose === 'index_only') {
    // 单指食指直画：仅食指伸直，中/无名/小指弯曲
    lm[2] = { x: offsetX - 0.04, y: offsetY + 0.05, z: 0 };
    lm[3] = { x: offsetX - 0.02, y: offsetY + 0.03, z: 0 };
    lm[4] = { x: offsetX + 0.01, y: offsetY + 0.03, z: 0 };
    lm[6] = { x: offsetX - 0.05, y: offsetY - 0.04, z: 0 };
    lm[8] = { x: offsetX - 0.06, y: offsetY - 0.16, z: 0 };
    lm[10] = { x: offsetX, y: offsetY - 0.03, z: 0 };
    lm[12] = { x: offsetX, y: offsetY + 0.04, z: 0 };
    lm[14] = { x: offsetX + 0.04, y: offsetY - 0.02, z: 0 };
    lm[16] = { x: offsetX + 0.03, y: offsetY + 0.04, z: 0 };
    lm[18] = { x: offsetX + 0.07, y: offsetY, z: 0 };
    lm[20] = { x: offsetX + 0.06, y: offsetY + 0.05, z: 0 };
  } else {
    // thumbs_up
    lm[2] = { x: offsetX - 0.05, y: offsetY + 0.04, z: 0 };
    lm[3] = { x: offsetX - 0.05, y: offsetY - 0.04, z: 0 };
    lm[4] = { x: offsetX - 0.05, y: offsetY - 0.14, z: 0 };
    lm[6] = { x: offsetX + 0.02, y: offsetY + 0.02, z: 0 };
    lm[8] = { x: offsetX + 0.01, y: offsetY + 0.06, z: 0 };
    lm[10] = { x: offsetX + 0.03, y: offsetY + 0.02, z: 0 };
    lm[12] = { x: offsetX + 0.02, y: offsetY + 0.07, z: 0 };
    lm[14] = { x: offsetX + 0.05, y: offsetY + 0.03, z: 0 };
    lm[16] = { x: offsetX + 0.04, y: offsetY + 0.07, z: 0 };
    lm[18] = { x: offsetX + 0.07, y: offsetY + 0.04, z: 0 };
    lm[20] = { x: offsetX + 0.06, y: offsetY + 0.08, z: 0 };
  }
  return lm;
}

const DEFAULT_GS: GestureSettings = {
  sensitivity: 1.0,
  cooldownMs: 800,
  mirrorCamera: false,
  smoothingMinCutoff: 1.4,
  smoothingBeta: 0.04,
  showSkeleton: true,
  showCameraPiP: true,
  airDrawTrigger: 'pinch',
};

describe('Calculus Vision 十大验收测试与核心算法', () => {
  it('验收 1：绘制带噪声抛物线点集 → 正确拟合二次函数并提供智能简化', () => {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const x = -3 + (6 * i) / 40;
      const noise = Math.sin(i * 1.7) * 0.03;
      const y = 0.98 * x * x + 2.03 * x - 1.01 + noise;
      pts.push({ x, y });
    }
    const fit = fitCurveFromPoints(pts);
    expect(fit.bestFit).not.toBeNull();
    expect(fit.bestFit!.type).toBe('quadratic');
    expect(fit.bestFit!.rSquared).toBeGreaterThan(0.99);
    expect(fit.bestFit!.isSimplifiedAvailable).toBe(true);
    expect(fit.bestFit!.simplifiedExpression).toContain('x^2');
  });

  it('验收 2：输入 x²，符号求导得到 2x（含真实中文步骤与数值回检）', () => {
    const res = computeDerivative('x^2', 1);
    expect(res.error).toBeUndefined();
    expect(res.resultExpression.replace(/\s+/g, '')).toBe('2x');
    expect(res.steps.length).toBeGreaterThanOrEqual(1);
    expect(res.verified).toBe(true);

    // 高阶导数验证：x² 的二阶导数为 2
    const res2 = computeDerivative('x^2', 2);
    expect(res2.resultExpression.replace(/\s+/g, '')).toBe('2');
  });

  it('验收 3：对 2x 求不定积分得到 x² + C（必须保留积分常数 +C）', () => {
    const res = computeIndefiniteIntegral('2x', 1);
    expect(res.isElementary).toBe(true);
    expect(res.resultExpression?.replace(/\s+/g, '')).toBe('x^2');
    expect(res.resultLatex).toContain('+ C');
    expect(res.verified).toBe(true);

    // 非初等原函数检测：exp(-x^2) 明确标记非初等
    const nonElem = computeIndefiniteIntegral('exp(-x^2)', 1);
    expect(nonElem.isElementary).toBe(false);
    expect(nonElem.reason).toBeTruthy();
  });

  it('验收 4：计算 x² 在 [0, 1] 上的定积分，精确结果为 1/3', () => {
    const res = computeDefiniteIntegral('x^2', 0, 1);
    expect(res.hasSingularity).toBe(false);
    expect(res.signedIntegral).toBeCloseTo(1 / 3, 9);
    expect(res.signedExact.exactText).toBe('1/3');

    // 上下限反向应取负号
    const rev = computeDefiniteIntegral('x^2', 1, 0);
    expect(rev.signedIntegral).toBeCloseTo(-1 / 3, 9);
    expect(rev.geometricArea).toBeCloseTo(1 / 3, 9);
  });

  it('验收 5：计算 sin(x) 在 [0, 2π] 上的定积分，带符号为 0，几何面积为 4', () => {
    const res = computeDefiniteIntegral('sin(x)', 0, 2 * Math.PI);
    expect(res.hasSingularity).toBe(false);
    expect(res.signedIntegral).toBeCloseTo(0, 8);
    expect(res.signedExact.exactText).toBe('0');
    expect(res.positiveArea).toBeCloseTo(2, 6);
    expect(res.negativeArea).toBeCloseTo(-2, 6);
    expect(res.geometricArea).toBeCloseTo(4, 6);
    expect(res.geometricExact.exactText).toBe('4');
  });

  it('验收 6：绘制 1/x 时严禁跨越原点连线，并识别垂直渐近线', () => {
    const compiled = compileExpression('1/x');
    const sampled = sampleFunctionSafely(compiled, -5, 5, -5, 5, 500);
    expect(sampled.segments.length).toBeGreaterThanOrEqual(2);
    expect(sampled.asymptotes.some((a) => Math.abs(a) < 1e-3)).toBe(true);
    for (const seg of sampled.segments) {
      const hasNeg = seg.some((p) => p.x < 0);
      const hasPos = seg.some((p) => p.x > 0);
      expect(hasNeg && hasPos).toBe(false);
    }
  });

  it('验收 7：y = x 在 [0, 1] 与 x 轴围成区域绕 x 轴旋转，体积精确为 π/3', () => {
    const res = computeRevolution({
      upperExpr: 'x',
      lowerExpr: '0',
      a: 0,
      b: 1,
      axis: 'x',
      method: 'disk',
      slices: 20,
      angleDeg: 360,
      showCrossSection: false,
      inspectSingleElement: false,
      selectedSliceIndex: 10,
      show2DRegion: true,
    });
    expect(res.hasError).toBeFalsy();
    expect(res.activeMethod.volume).toBeCloseTo(Math.PI / 3, 6);
    expect(res.activeMethod.exact.exactText).toBe('π/3');
  });

  it('验收 8：同一区域绕 y 轴旋转，体积精确为 2π/3', () => {
    const res = computeRevolution({
      upperExpr: 'x',
      lowerExpr: '0',
      a: 0,
      b: 1,
      axis: 'y',
      method: 'shell',
      slices: 20,
      angleDeg: 360,
      showCrossSection: false,
      inspectSingleElement: false,
      selectedSliceIndex: 10,
      show2DRegion: true,
    });
    expect(res.hasError).toBeFalsy();
    expect(res.activeMethod.volume).toBeCloseTo((2 * Math.PI) / 3, 6);
    expect(res.activeMethod.exact.exactText).toBe('2π/3');
  });

  it('验收 9：验证柱壳法与圆盘/圆环法在典型区域上计算结果完全一致', () => {
    // 区域 1：y = x, y = 0, [0, 1] 绕 x 轴
    const r1 = computeRevolution({
      upperExpr: 'x',
      lowerExpr: '0',
      a: 0,
      b: 1,
      axis: 'x',
      method: 'disk',
      slices: 20,
      angleDeg: 360,
      showCrossSection: false,
      inspectSingleElement: false,
      selectedSliceIndex: 5,
      show2DRegion: true,
    });
    expect(Math.abs(r1.diskOrWasherSummary.volume - r1.shellSummary.volume)).toBeLessThan(1e-4);

    // 区域 2：圆环区域 y = x 与 y = x^2 在 [0, 1] 绕 y 轴（理论体积 π/6）
    const r2 = computeRevolution({
      upperExpr: 'x',
      lowerExpr: 'x^2',
      a: 0,
      b: 1,
      axis: 'y',
      method: 'washer',
      slices: 20,
      angleDeg: 360,
      showCrossSection: false,
      inspectSingleElement: false,
      selectedSliceIndex: 5,
      show2DRegion: true,
    });
    expect(r2.shellSummary.volume).toBeCloseTo(Math.PI / 6, 6);
    expect(r2.diskOrWasherSummary.volume).toBeCloseTo(Math.PI / 6, 4);
    expect(r2.methodsConsistent).toBe(true);

    // 回归校验：π/3 与 2π/3 在数值容差 1e-5 下不得被误匹配为 111/106 或 111/53
    expect(formatExactValue(Math.PI / 3, 1e-5).exactText).toBe('π/3');
    expect(formatExactValue((2 * Math.PI) / 3, 1e-5).exactText).toBe('2π/3');
    expect(r1.shellSummary.exact.exactText).toBe('π/3');
  });

  it('验收 10：无摄像头环境下核心检测与数学功能正常运行不抛异常', () => {
    expect(typeof isCameraSupported()).toBe('boolean');
    const riemann = computeRiemannSum('x^2', 0, 1, 10000, 'midpoint');
    expect(riemann.n).toBe(10000);
    expect(riemann.sum).toBeCloseTo(1 / 3, 6);
    expect(riemann.isAggregatedRender).toBe(true);
    expect(riemann.rectangles.length).toBeLessThanOrEqual(400);
  });

  it('扩展：曲线拟合支持正弦、绝对值、反比例与单值检验及样条兜底', () => {
    // 正弦曲线
    const sinPts = Array.from({ length: 45 }, (_, i) => {
      const x = -Math.PI + (2 * Math.PI * i) / 44;
      return { x, y: Math.sin(x) };
    });
    const sinFit = fitCurveFromPoints(sinPts);
    expect(sinFit.bestFit?.type).toBe('sine');
    expect(sinFit.bestFit?.rSquared).toBeGreaterThan(0.98);

    // 绝对值曲线
    const absPts = Array.from({ length: 40 }, (_, i) => {
      const x = -4 + (8 * i) / 39;
      return { x, y: Math.abs(x - 0.5) - 1 };
    });
    const absFit = fitCurveFromPoints(absPts);
    expect(['absolute', 'piecewise']).toContain(absFit.bestFit?.type);
    expect(absFit.bestFit?.rSquared).toBeGreaterThan(0.97);

    // 回归校验：局部 U 型抛物线 0.74x² - 0.65 不得被低频巨幅正弦波误拟合
    const uPts = Array.from({ length: 35 }, (_, i) => {
      const x = -2.2 + (4.4 * i) / 34;
      return { x, y: 0.74 * x * x - 0.65 };
    });
    const uFit = fitCurveFromPoints(uPts);
    expect(uFit.bestFit?.type).toBe('quadratic');

    // 折返非单值轨迹检测
    const loopPts = Array.from({ length: 30 }, (_, i) => {
      const t = (i / 29) * Math.PI * 2;
      return { x: Math.cos(t), y: Math.sin(t) };
    });
    const loopFit = fitCurveFromPoints(loopPts);
    expect(loopFit.isSingleValued).toBe(false);
    expect(loopFit.singleValuedWarning).toBeTruthy();
  });

  it('扩展：微积分基本定理 FTC 累计值与导数关系一致', () => {
    const table = buildFTCTable('2x', 0, -3, 3, 120);
    expect(table.evaluateIntegral(2)).toBeCloseTo(4, 4);
    expect(table.evaluateIntegral(-2)).toBeCloseTo(4, 4);
    expect(table.evaluateF(2)).toBeCloseTo(4, 6);
  });

  it('扩展：手势状态机（捏合、右滑求导、左滑积分、握拳黎曼、竖大拇指确认、双手缩放）', () => {
    const filter = new OneEuroFilter2D(1.4, 0.04);
    const p1 = filter.filter({ x: 0.5, y: 0.5 }, 0);
    const p2 = filter.filter({ x: 0.52, y: 0.5 }, 16);
    expect(p2.x).toBeGreaterThan(p1.x);
    expect(p2.x).toBeLessThan(0.52);

    const fsm = new GestureStateMachine();
    // 捏合绘制
    const pinchOut = fsm.update([{ landmarks: makeMockHand('pinch'), handedness: 'Right' }], 100, DEFAULT_GS);
    expect(pinchOut.activeGesture).toBe('pinch');
    expect(pinchOut.isPinching).toBe(true);

    // 松开后快速右滑 → 求导
    fsm.reset();
    fsm.update([{ landmarks: makeMockHand('open', 0.25, 0.5), handedness: 'Right' }], 1000, DEFAULT_GS);
    fsm.update([{ landmarks: makeMockHand('open', 0.35, 0.5), handedness: 'Right' }], 1060, DEFAULT_GS);
    fsm.update([{ landmarks: makeMockHand('open', 0.45, 0.5), handedness: 'Right' }], 1120, DEFAULT_GS);
    const swipeRight = fsm.update(
      [{ landmarks: makeMockHand('open', 0.62, 0.5), handedness: 'Right' }],
      1180,
      DEFAULT_GS,
    );
    expect(swipeRight.event?.type).toBe('swipe_right');

    // 拿笔式捏合（后三指自然弯曲 + 食指拇指前捏）→ 必须识别为捏合，绝不误判为握拳
    fsm.reset();
    const penPinchOut = fsm.update(
      [{ landmarks: makeMockHand('pen_pinch'), handedness: 'Right' }],
      2000,
      DEFAULT_GS,
    );
    expect(penPinchOut.activeGesture).toBe('pinch');
    expect(penPinchOut.isPinching).toBe(true);
    expect(penPinchOut.pinchStrength).toBeGreaterThan(0.8);

    // 单指食指直画姿态检测
    fsm.reset();
    const indexOnlyOut = fsm.update(
      [{ landmarks: makeMockHand('index_only'), handedness: 'Right' }],
      2500,
      { ...DEFAULT_GS, airDrawTrigger: 'index' },
    );
    expect(indexOnlyOut.isIndexDrawingPose).toBe(true);
    expect(indexOnlyOut.gestureLabel).toBe('食指直画中');

    // 五指张开时不得识别为单指直画
    const openOut = fsm.update(
      [{ landmarks: makeMockHand('open'), handedness: 'Right' }],
      2600,
      { ...DEFAULT_GS, airDrawTrigger: 'index' },
    );
    expect(openOut.isIndexDrawingPose).toBe(false);

    // 紧实握拳蓄力（750ms 以上）→ 黎曼和
    fsm.reset();
    fsm.update([{ landmarks: makeMockHand('fist', 0.5, 0.5), handedness: 'Left' }], 3000, DEFAULT_GS);
    const fistOut = fsm.update([{ landmarks: makeMockHand('fist', 0.5, 0.5), handedness: 'Left' }], 3850, DEFAULT_GS);
    expect(fistOut.event?.type).toBe('fist');

    // 竖起大拇指蓄力 → 确认
    fsm.reset();
    fsm.update([{ landmarks: makeMockHand('thumbs_up', 0.5, 0.5), handedness: 'Right' }], 5000, DEFAULT_GS);
    const thumbOut = fsm.update(
      [{ landmarks: makeMockHand('thumbs_up', 0.5, 0.5), handedness: 'Right' }],
      5650,
      DEFAULT_GS,
    );
    expect(thumbOut.event?.type).toBe('thumbs_up');

    // 双手拉开 → 放大
    fsm.reset();
    fsm.update(
      [
        { landmarks: makeMockHand('open', 0.4, 0.5), handedness: 'Left' },
        { landmarks: makeMockHand('open', 0.6, 0.5), handedness: 'Right' },
      ],
      7000,
      DEFAULT_GS,
    );
    const zoomInOut = fsm.update(
      [
        { landmarks: makeMockHand('open', 0.28, 0.5), handedness: 'Left' },
        { landmarks: makeMockHand('open', 0.72, 0.5), handedness: 'Right' },
      ],
      7100,
      DEFAULT_GS,
    );
    expect(zoomInOut.activeGesture).toBe('two_zoom_in');
    expect(zoomInOut.zoomFactor).toBeLessThan(1);
  });

  it('扩展：一键清空功能可彻底重置函数与轨迹并支持重新添加', () => {
    const store = useLabStore.getState();
    store.addFunction('sin(x)', 'primary');
    store.setCurrentStroke([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    expect(useLabStore.getState().functions.length).toBeGreaterThan(0);

    store.clearAll();
    const after = useLabStore.getState();
    expect(after.functions).toEqual([]);
    expect(after.activeFunctionId).toBe('');
    expect(after.currentStroke).toEqual([]);
    expect(after.lastRawStroke).toEqual([]);
    expect(after.fitResult).toBeNull();
    expect(after.derivativeResult).toBeNull();
    expect(after.integralResult).toBeNull();

    // 清空后点击预设或调用 updateFunctionExpression 应自动创建新函数
    after.updateFunctionExpression('', 'x^2');
    expect(useLabStore.getState().functions.length).toBe(1);
    expect(useLabStore.getState().functions[0].expression).toBe('x^2');
  });

  it('扩展：内联数学键盘支持光标落括号内、选区包裹、平方与退格', () => {
    const byId = (id: string) => MATH_KEYPAD_KEYS.find((k) => k.id === id)!;

    // 插入 sin() 时光标自动落入括号中央
    const r1 = applyKeypadEdit('', 0, 0, byId('sin'));
    expect(r1.value).toBe('sin()');
    expect(r1.selectionStart).toBe(4);
    expect(r1.selectionEnd).toBe(4);

    // 选中 x 后点 sin 自动包裹为 sin(x)
    const r2 = applyKeypadEdit('2*x+1', 2, 3, byId('sin'));
    expect(r2.value).toBe('2*sin(x)+1');

    // 插入 □²、π、退格与清空
    const r3 = applyKeypadEdit('sin(x)', 6, 6, byId('sq'));
    expect(r3.value).toBe('sin(x)^2');

    const r4 = applyKeypadEdit('2*', 2, 2, byId('pi'));
    expect(r4.value).toBe('2*pi');

    const r5 = applyKeypadEdit('x^2', 3, 3, byId('bksp'));
    expect(r5.value).toBe('x^');

    const r6 = applyKeypadEdit('sin(x)', 0, 0, byId('clear'));
    expect(r6.value).toBe('');
  });

  it('扩展：面板自定义尺寸夹紧工具处理正常范围与异常边界', () => {
    expect(clampPanelSize(340, 260, 520)).toBe(340);
    expect(clampPanelSize(120, 260, 520)).toBe(260);
    expect(clampPanelSize(880, 260, 520)).toBe(520);
    expect(clampPanelSize(319.6, 260, 520)).toBe(320);
    expect(clampPanelSize(Number.NaN, 180, 600)).toBe(180);
    expect(clampPanelSize(400, 300, 200)).toBe(300);
  });

  it('扩展：高阶导数链正确计算 sin(x) 四阶循环与 x³ 归零阶', () => {
    const sinChain = computeHigherDerivatives('sin(x)', 4);
    expect(sinChain.length).toBe(4);
    expect(sinChain.every((item) => !item.error)).toBe(true);
    // 验证在 x = 0.7 处四阶导数等于 sin(0.7)
    const x = 0.7;
    expect(compileExpression(sinChain[0].expression).evaluate(x)).toBeCloseTo(Math.cos(x), 8);
    expect(compileExpression(sinChain[1].expression).evaluate(x)).toBeCloseTo(-Math.sin(x), 8);
    expect(compileExpression(sinChain[2].expression).evaluate(x)).toBeCloseTo(-Math.cos(x), 8);
    expect(compileExpression(sinChain[3].expression).evaluate(x)).toBeCloseTo(Math.sin(x), 8);

    const cubicChain = computeHigherDerivatives('x^3', 4);
    expect(cubicChain[2].expression.replace(/\s+/g, '')).toBe('6');
    expect(cubicChain[3].isZero).toBe(true);
  });

  it('扩展：泰勒展开精准匹配常见函数系数并识别不可展开点', () => {
    // sin(x) 在 x0=0 的 5 阶展开：x - x³/6 + x⁵/120
    const tSin = computeTaylorExpansion('sin(x)', 0, 5);
    expect(tSin.isValidAtCenter).toBe(true);
    expect(tSin.coefficients[0]).toBeCloseTo(0, 10);
    expect(tSin.coefficients[1]).toBeCloseTo(1, 10);
    expect(tSin.coefficients[2]).toBeCloseTo(0, 10);
    expect(tSin.coefficients[3]).toBeCloseTo(-1 / 6, 10);
    expect(tSin.coefficients[4]).toBeCloseTo(0, 10);
    expect(tSin.coefficients[5]).toBeCloseTo(1 / 120, 10);
    expect(evaluateTaylorPolynomial(tSin.coefficients, 0, 0.5)).toBeCloseTo(Math.sin(0.5), 4);
    expect(tSin.polynomialLatex).toContain('\\frac{1}{6}');
    expect(tSin.polynomialLatex).toContain('\\frac{1}{120}');

    // exp(x) 在 x0=0 的 4 阶展开
    const tExp = computeTaylorExpansion('exp(x)', 0, 4);
    expect(tExp.isValidAtCenter).toBe(true);
    expect(tExp.coefficients).toEqual([1, 1, 0.5, 1 / 6, 1 / 24]);

    // ln(x) 在 x0=1 的 3 阶展开：(x-1) - (x-1)²/2 + (x-1)³/3
    const tLn = computeTaylorExpansion('ln(x)', 1, 3);
    expect(tLn.isValidAtCenter).toBe(true);
    expect(tLn.coefficients[0]).toBeCloseTo(0, 10);
    expect(tLn.coefficients[1]).toBeCloseTo(1, 10);
    expect(tLn.coefficients[2]).toBeCloseTo(-0.5, 10);
    expect(tLn.coefficients[3]).toBeCloseTo(1 / 3, 10);

    // 不可展开点（无定义 / 尖点）必须清晰拒绝
    expect(computeTaylorExpansion('ln(x)', 0, 3).isValidAtCenter).toBe(false);
    expect(computeTaylorExpansion('1/x', 0, 3).isValidAtCenter).toBe(false);
    expect(computeTaylorExpansion('abs(x)', 0, 3).isValidAtCenter).toBe(false);
  });

  it('扩展：高阶导数支持 8 阶展开且 sin(x) 第 8 阶回归原函数', () => {
    const chain8 = computeHigherDerivatives('sin(x)', 8);
    expect(chain8.length).toBe(8);
    expect(chain8.every((item) => !item.error)).toBe(true);
    const x = 0.63;
    expect(compileExpression(chain8[7].expression).evaluate(x)).toBeCloseTo(Math.sin(x), 7);
  });

  it('扩展：泰勒多阶对比一次性切片且误差随阶数单调递减', () => {
    const curves = computeTaylorMultiOrders('sin(x)', 0, [5, 1, 7, 3, 3]);
    expect(curves.map((c) => c.order)).toEqual([1, 3, 5, 7]);
    expect(curves[curves.length - 1].color).toBe('#2dd4bf');
    // 误差在 [-1, 1] 上随阶数严格递减
    for (let i = 1; i < curves.length; i++) {
      expect(curves[i].result.maxErrorNearCenter).toBeLessThan(curves[i - 1].result.maxErrorNearCenter);
    }
    expect(curves[0].result.coefficients).toEqual([0, 1]);
    expect(curves[2].result.coefficients[5]).toBeCloseTo(1 / 120, 10);
  });

  it('扩展：跨模式同屏叠加状态保持、联动刷新与清空复位', () => {
    const store = useLabStore.getState();
    store.updateFunctionExpression(store.activeFunctionId || '', 'sin(x)');
    store.setSelectedDerivativeOrders([1, 2]);
    store.setSelectedTaylorOrders([1, 3, 5]);
    store.setTaylorCenter(0);

    // 跨模式切换不应关闭已开启的叠加层
    store.setMode('derivative');
    store.setMode('taylor');
    store.setMode('explore');
    const st = useLabStore.getState();
    expect(st.showHigherDerivativesOnGraph).toBe(true);
    expect(st.selectedDerivativeOrders).toEqual([1, 2]);
    expect(st.showTaylorOnGraph).toBe(true);
    expect(st.taylorCurves.map((c) => c.order)).toEqual([1, 3, 5]);

    // 更新函数表达式应同步刷新导数与泰勒结果
    st.updateFunctionExpression(st.activeFunctionId, 'cos(x)');
    const updated = useLabStore.getState();
    expect(updated.taylorResult?.coefficients[0]).toBeCloseTo(1, 10);
    expect(compileExpression(updated.higherDerivatives[0].expression).evaluate(0.5)).toBeCloseTo(-Math.sin(0.5), 8);

    // clearOverlayLayers 只关闭叠加层，保留原函数
    updated.clearOverlayLayers();
    const afterClearOverlay = useLabStore.getState();
    expect(afterClearOverlay.showHigherDerivativesOnGraph).toBe(false);
    expect(afterClearOverlay.showTaylorOnGraph).toBe(false);
    expect(afterClearOverlay.showTangentOverlay).toBe(false);
    expect(afterClearOverlay.functions.length).toBeGreaterThanOrEqual(1);

    // 重新开启后 clearAll 应彻底清空
    afterClearOverlay.setSelectedDerivativeOrders([1, 2]);
    afterClearOverlay.setSelectedTaylorOrders([1, 3]);
    afterClearOverlay.clearAll();
    const afterClearAll = useLabStore.getState();
    expect(afterClearAll.showHigherDerivativesOnGraph).toBe(false);
    expect(afterClearAll.showTaylorOnGraph).toBe(false);
    expect(afterClearAll.taylorCurves).toEqual([]);
    expect(afterClearAll.higherDerivatives).toEqual([]);
  });
});
