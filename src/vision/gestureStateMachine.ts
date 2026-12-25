import type { GestureEvent, GestureFrameOutput, GestureSettings, GestureType, Point2D } from '../types/calculus';
import { OneEuroFilter2D } from './filters';

/** 归一化三维手部关键点（兼容 MediaPipe NormalizedLandmark） */
export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface DetectedHandInput {
  landmarks: HandLandmark[];
  handedness: 'Left' | 'Right' | string;
}

const GESTURE_LABELS: Record<GestureType, string> = {
  none: '未检测到手势',
  point: '食指控制光标',
  pinch: '捏合绘制 / 拖拽',
  swipe_right: '右滑求导',
  swipe_left: '左滑不定积分',
  fist: '握拳 · 黎曼和',
  open_hold: '五指保持 · 暂停动画',
  two_zoom_in: '双手拉开 · 放大',
  two_zoom_out: '双手靠近 · 缩小',
  thumbs_up: '竖起大拇指 · 确认',
  two_rotate: '双手旋转 · 3D 视角',
};

function dist2D(a: HandLandmark, b: HandLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** 判定单根手指是否伸直（基于指尖与近端关节到腕部的相对距离） */
function isFingerExtended(lm: HandLandmark[], tipIdx: number, pipIdx: number, wristIdx = 0): boolean {
  const dTip = dist2D(lm[tipIdx], lm[wristIdx]);
  const dPip = dist2D(lm[pipIdx], lm[wristIdx]);
  return dTip > dPip * 1.12;
}

/** 判定大拇指是否伸出且朝上 */
function isThumbsUpPose(lm: HandLandmark[], palmScale: number): boolean {
  const thumbUp = lm[4].y < lm[3].y - palmScale * 0.14 && lm[4].y < lm[2].y - palmScale * 0.25;
  const thumbFarFromIndex = dist2D(lm[4], lm[6]) > palmScale * 0.45;
  const indexCurled = !isFingerExtended(lm, 8, 6);
  const middleCurled = !isFingerExtended(lm, 12, 10);
  const ringCurled = !isFingerExtended(lm, 16, 14);
  const pinkyCurled = !isFingerExtended(lm, 20, 18);
  return thumbUp && thumbFarFromIndex && indexCurled && middleCurled && ringCurled && pinkyCurled;
}

/** 判定五指张开 */
function isOpenPalm(lm: HandLandmark[]): boolean {
  const index = isFingerExtended(lm, 8, 6);
  const middle = isFingerExtended(lm, 12, 10);
  const ring = isFingerExtended(lm, 16, 14);
  const pinky = isFingerExtended(lm, 20, 18);
  const thumbOpen = dist2D(lm[4], lm[17]) > dist2D(lm[5], lm[17]) * 1.05;
  return index && middle && ring && pinky && thumbOpen;
}

/** 将舒适活动区 [0.12, 0.88] 线性映射至完整画布 [0, 1]，胸前自然动手指即可覆盖全屏 */
function mapActiveZone(val: number, minEdge = 0.12, maxEdge = 0.88): number {
  return Math.max(0, Math.min(1, (val - minEdge) / (maxEdge - minEdge)));
}

/** 判定紧实握拳（四指弯曲且食指尖折回掌心近端，避免把“拿笔对捏”误判为握拳） */
function isTightFist(lm: HandLandmark[]): boolean {
  const indexCurled = !isFingerExtended(lm, 8, 6);
  const middleCurled = !isFingerExtended(lm, 12, 10);
  const ringCurled = !isFingerExtended(lm, 16, 14);
  const pinkyCurled = !isFingerExtended(lm, 20, 18);
  const indexNearPalm = dist2D(lm[8], lm[0]) < dist2D(lm[5], lm[0]) * 1.12;
  return indexCurled && middleCurled && ringCurled && pinkyCurled && indexNearPalm;
}

/** 判定单指食指直画姿态（食指伸直，中/无名/小指弯曲） */
function isIndexOnlyPose(lm: HandLandmark[]): boolean {
  const index = isFingerExtended(lm, 8, 6);
  const middle = isFingerExtended(lm, 12, 10);
  const ring = isFingerExtended(lm, 16, 14);
  const pinky = isFingerExtended(lm, 20, 18);
  return index && !middle && !ring && !pinky;
}

interface PalmSample {
  x: number;
  y: number;
  t: number;
}

/**
 * 10 手势完整状态机
 * 包含：防误触迟滞、蓄力进度、冷却时间、左右手兼容、镜像坐标修正、冲突仲裁
 */
export class GestureStateMachine {
  private cursorFilter = new OneEuroFilter2D(1.4, 0.04);
  private palmHistory: PalmSample[] = [];
  private isPinching = false;
  private holdGesture: GestureType = 'none';
  private holdStartMs = 0;
  private holdTriggered = false;
  private lastActionMs = -10000;
  private lastSwipeMs = -10000;
  private prevTwoHandDist: number | null = null;
  private prevTwoHandAngle: number | null = null;
  private prevFistX: number | null = null;
  private lastGesture: GestureType = 'none';

  public reset(): void {
    this.cursorFilter.reset();
    this.palmHistory = [];
    this.isPinching = false;
    this.holdGesture = 'none';
    this.holdStartMs = 0;
    this.holdTriggered = false;
    this.prevTwoHandDist = null;
    this.prevTwoHandAngle = null;
    this.prevFistX = null;
    this.lastGesture = 'none';
  }

  private mirrorX(x: number, mirror: boolean): number {
    return mirror ? 1 - x : x;
  }

  public update(hands: DetectedHandInput[], timestampMs: number, settings: GestureSettings): GestureFrameOutput {
    this.cursorFilter.setParams(settings.smoothingMinCutoff, settings.smoothingBeta);
    const cooldownMs = settings.cooldownMs;
    const sens = Math.max(0.5, Math.min(1.5, settings.sensitivity));
    const cooldownRemaining = Math.max(0, (cooldownMs - (timestampMs - this.lastActionMs)) / 1000);
    const handedness = hands.map((h) => h.handedness);

    if (hands.length === 0) {
      this.isPinching = false;
      this.holdGesture = 'none';
      this.holdTriggered = false;
      this.prevTwoHandDist = null;
      this.prevTwoHandAngle = null;
      this.prevFistX = null;
      this.palmHistory = [];
      return {
        activeGesture: 'none',
        gestureLabel: GESTURE_LABELS.none,
        cursor: null,
        isPinching: false,
        isIndexDrawingPose: false,
        pinchStrength: 0,
        progress: 0,
        cooldownRemaining,
        event: null,
        handedness: [],
      };
    }

    // ================= 双手冲突仲裁（优先级高于单手） =================
    if (hands.length >= 2) {
      const h0 = hands[0].landmarks;
      const h1 = hands[1].landmarks;
      const p0 = { x: this.mirrorX(h0[9].x, settings.mirrorCamera), y: h0[9].y };
      const p1 = { x: this.mirrorX(h1[9].x, settings.mirrorCamera), y: h1[9].y };
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const midCursor: Point2D = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };

      this.isPinching = false;
      this.holdGesture = 'none';
      this.palmHistory = [];

      let gesture: GestureType = 'none';
      let zoomFactor: number | undefined;
      let cameraRotationDelta: { yaw: number; pitch: number } | undefined;
      let event: GestureEvent | null = null;

      if (this.prevTwoHandDist !== null && this.prevTwoHandAngle !== null) {
        const dDist = dist - this.prevTwoHandDist;
        let dAngle = angle - this.prevTwoHandAngle;
        if (dAngle > Math.PI) dAngle -= 2 * Math.PI;
        if (dAngle < -Math.PI) dAngle += 2 * Math.PI;

        const distThresh = 0.008 / sens;
        const rotThresh = 0.025 / sens;

        if (Math.abs(dAngle) > rotThresh && Math.abs(dAngle) * 0.8 > Math.abs(dDist)) {
          gesture = 'two_rotate';
          cameraRotationDelta = { yaw: dAngle * 2.2 * sens, pitch: ((p0.y + p1.y) * 0.5 - 0.5) * 0.02 };
          event = {
            type: 'two_rotate',
            timestamp: timestampMs,
            label: GESTURE_LABELS.two_rotate,
            value: dAngle,
          };
        } else if (dDist > distThresh) {
          gesture = 'two_zoom_in';
          zoomFactor = 1 - Math.min(0.18, dDist * 2.2 * sens); // 视窗范围缩小 = 放大
          event = {
            type: 'two_zoom_in',
            timestamp: timestampMs,
            label: GESTURE_LABELS.two_zoom_in,
            value: zoomFactor,
          };
        } else if (dDist < -distThresh) {
          gesture = 'two_zoom_out';
          zoomFactor = 1 + Math.min(0.22, Math.abs(dDist) * 2.2 * sens); // 视窗范围扩大 = 缩小
          event = {
            type: 'two_zoom_out',
            timestamp: timestampMs,
            label: GESTURE_LABELS.two_zoom_out,
            value: zoomFactor,
          };
        } else {
          gesture = this.lastGesture === 'two_rotate' ? 'two_rotate' : 'point';
        }
      }

      this.prevTwoHandDist = dist;
      this.prevTwoHandAngle = angle;
      this.lastGesture = gesture;
      return {
        activeGesture: gesture,
        gestureLabel: GESTURE_LABELS[gesture],
        cursor: midCursor,
        isPinching: false,
        isIndexDrawingPose: false,
        pinchStrength: 0,
        progress: 1,
        cooldownRemaining,
        event,
        handedness,
        zoomFactor,
        cameraRotationDelta,
      };
    }

    // 单手：清除双手追踪历史
    this.prevTwoHandDist = null;
    this.prevTwoHandAngle = null;

    const hand = hands[0];
    const lm = hand.landmarks;
    const palmScale = Math.max(0.06, dist2D(lm[0], lm[9]));

    // 计算镜像修正、舒适区映射并滤波后的食指指尖坐标
    const rawCursor: Point2D = {
      x: mapActiveZone(this.mirrorX(lm[8].x, settings.mirrorCamera)),
      y: mapActiveZone(lm[8].y),
    };
    const cursor = this.cursorFilter.filter(rawCursor, timestampMs);
    const palmCenter: PalmSample = {
      x: this.mirrorX(lm[9].x, settings.mirrorCamera),
      y: lm[9].y,
      t: timestampMs,
    };

    // 计算单指直画姿态与实时捏合度
    const pinchRatio = dist2D(lm[4], lm[8]) / palmScale;
    const pinchStrength = Math.max(0, Math.min(1, (0.75 - pinchRatio) / (0.75 - 0.2)));
    const isIndexDrawingPose = isIndexOnlyPose(lm);

    // 1. 捏合判定（放宽迟滞防抖阈值；仅排除紧实握拳，绝不误杀拿笔式捏合）
    const pinchEnter = 0.44 * Math.sqrt(sens);
    const pinchExit = 0.62 * Math.sqrt(sens);
    const middleExtended = isFingerExtended(lm, 12, 10);
    const isFullFistPose = isTightFist(lm);

    if (!isFullFistPose && !this.isPinching && pinchRatio < pinchEnter) {
      this.isPinching = true;
    } else if (isFullFistPose || (this.isPinching && pinchRatio > pinchExit)) {
      this.isPinching = false;
    }

    if (this.isPinching) {
      this.holdGesture = 'none';
      this.holdTriggered = false;
      this.palmHistory = [];
      this.prevFistX = null;
      this.lastGesture = 'pinch';
      return {
        activeGesture: 'pinch',
        gestureLabel: GESTURE_LABELS.pinch,
        cursor,
        isPinching: true,
        isIndexDrawingPose,
        pinchStrength,
        progress: 1,
        cooldownRemaining,
        event: null,
        handedness,
      };
    }

    // 2. 竖起大拇指 → 确认操作（需保持 550ms 且遵守冷却）
    if (isThumbsUpPose(lm, palmScale)) {
      this.prevFistX = null;
      this.palmHistory = [];
      if (this.holdGesture !== 'thumbs_up') {
        this.holdGesture = 'thumbs_up';
        this.holdStartMs = timestampMs;
        this.holdTriggered = false;
      }
      const holdNeedMs = 520 / sens;
      const progress = Math.min(1, (timestampMs - this.holdStartMs) / holdNeedMs);
      let event: GestureEvent | null = null;
      if (progress >= 1 && !this.holdTriggered && timestampMs - this.lastActionMs >= cooldownMs) {
        this.holdTriggered = true;
        this.lastActionMs = timestampMs;
        event = {
          type: 'thumbs_up',
          timestamp: timestampMs,
          label: GESTURE_LABELS.thumbs_up,
        };
      }
      this.lastGesture = 'thumbs_up';
      return {
        activeGesture: 'thumbs_up',
        gestureLabel: GESTURE_LABELS.thumbs_up,
        cursor,
        isPinching: false,
        isIndexDrawingPose: false,
        pinchStrength,
        progress,
        cooldownRemaining: Math.max(0, (cooldownMs - (timestampMs - this.lastActionMs)) / 1000),
        event,
        handedness,
      };
    }

    // 3. 紧实握拳 → 进入黎曼和可视化，进入后左右移动调节矩形数量 n
    // 当高速挥动时重置蓄力，避免绘制动作或甩手误触发
    if (isFullFistPose) {
      let riemannDelta: number | undefined;
      let fistSpeed = 0;
      if (this.prevFistX !== null) {
        const dx = palmCenter.x - this.prevFistX;
        fistSpeed = Math.abs(dx);
        if (fistSpeed > 0.015 / sens) {
          riemannDelta = Math.round(dx * 65 * sens);
        }
      }
      this.prevFistX = palmCenter.x;

      if (this.holdGesture !== 'fist' || fistSpeed > 0.07) {
        this.holdGesture = 'fist';
        this.holdStartMs = timestampMs;
        this.holdTriggered = false;
      }
      const holdNeedMs = 750 / sens;
      const progress = Math.min(1, (timestampMs - this.holdStartMs) / holdNeedMs);
      let event: GestureEvent | null = null;
      if (progress >= 1 && !this.holdTriggered && timestampMs - this.lastActionMs >= cooldownMs) {
        this.holdTriggered = true;
        this.lastActionMs = timestampMs;
        event = {
          type: 'fist',
          timestamp: timestampMs,
          label: GESTURE_LABELS.fist,
        };
      }
      this.lastGesture = 'fist';
      return {
        activeGesture: 'fist',
        gestureLabel: GESTURE_LABELS.fist,
        cursor,
        isPinching: false,
        isIndexDrawingPose: false,
        pinchStrength,
        progress,
        cooldownRemaining: Math.max(0, (cooldownMs - (timestampMs - this.lastActionMs)) / 1000),
        event,
        handedness,
        riemannDelta,
      };
    }

    this.prevFistX = null;

    // 4. 张开五指：检测快速左/右滑动（求导/积分）与静止保持（暂停动画）
    if (isOpenPalm(lm)) {
      this.palmHistory.push(palmCenter);
      // 只保留最近 420ms 轨迹
      this.palmHistory = this.palmHistory.filter((s) => timestampMs - s.t <= 420);

      if (this.palmHistory.length >= 4 && timestampMs - this.lastSwipeMs >= cooldownMs) {
        const oldest = this.palmHistory[0];
        const dtSec = Math.max(0.05, (palmCenter.t - oldest.t) / 1000);
        const dx = palmCenter.x - oldest.x;
        const dy = Math.abs(palmCenter.y - oldest.y);
        const speed = Math.abs(dx) / dtSec;
        const dispThresh = 0.22 / sens;
        const speedThresh = 0.52 / sens;

        if (Math.abs(dx) > dispThresh && speed > speedThresh && dy < Math.abs(dx) * 0.65) {
          const swipeType: GestureType = dx > 0 ? 'swipe_right' : 'swipe_left';
          this.lastSwipeMs = timestampMs;
          this.lastActionMs = timestampMs;
          this.palmHistory = [];
          this.holdGesture = 'none';
          this.holdTriggered = false;
          this.lastGesture = swipeType;
          return {
            activeGesture: swipeType,
            gestureLabel: GESTURE_LABELS[swipeType],
            cursor,
            isPinching: false,
            isIndexDrawingPose: false,
            pinchStrength,
            progress: 1,
            cooldownRemaining: cooldownMs / 1000,
            event: {
              type: swipeType,
              timestamp: timestampMs,
              label: GESTURE_LABELS[swipeType],
            },
            handedness,
          };
        }
      }

      // 五指张开并静止保持 → 暂停动画
      if (this.holdGesture !== 'open_hold') {
        this.holdGesture = 'open_hold';
        this.holdStartMs = timestampMs;
        this.holdTriggered = false;
      }
      // 如果手掌剧烈移动则重置保持计时
      if (this.palmHistory.length >= 2) {
        const oldest = this.palmHistory[0];
        if (Math.hypot(palmCenter.x - oldest.x, palmCenter.y - oldest.y) > 0.08) {
          this.holdStartMs = timestampMs;
        }
      }
      const holdNeedMs = 780 / sens;
      const progress = Math.min(1, (timestampMs - this.holdStartMs) / holdNeedMs);
      let event: GestureEvent | null = null;
      if (progress >= 1 && !this.holdTriggered && timestampMs - this.lastActionMs >= cooldownMs) {
        this.holdTriggered = true;
        this.lastActionMs = timestampMs;
        event = {
          type: 'open_hold',
          timestamp: timestampMs,
          label: GESTURE_LABELS.open_hold,
        };
      }
      this.lastGesture = 'open_hold';
      return {
        activeGesture: 'open_hold',
        gestureLabel: GESTURE_LABELS.open_hold,
        cursor,
        isPinching: false,
        isIndexDrawingPose: false,
        pinchStrength,
        progress,
        cooldownRemaining: Math.max(0, (cooldownMs - (timestampMs - this.lastActionMs)) / 1000),
        event,
        handedness,
      };
    }

    // 5. 默认：食指伸出控制光标（或在食指直画模式下直接作为落笔信号）
    this.holdGesture = 'none';
    this.holdTriggered = false;
    this.palmHistory = [];
    const indexExtended = isFingerExtended(lm, 8, 6);
    const active: GestureType = indexExtended && !middleExtended ? 'point' : 'point';
    this.lastGesture = active;
    return {
      activeGesture: active,
      gestureLabel:
        settings.airDrawTrigger === 'index' && isIndexDrawingPose
          ? '食指直画中'
          : GESTURE_LABELS[active],
      cursor,
      isPinching: false,
      isIndexDrawingPose,
      pinchStrength,
      progress: 0,
      cooldownRemaining,
      event: null,
      handedness,
    };
  }
}

export { GESTURE_LABELS };
