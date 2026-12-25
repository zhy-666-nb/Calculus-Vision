import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';

/** 桌面端断点（与 Tailwind `lg:` 一致） */
const DESKTOP_BREAKPOINT = 1024;
/** 移动端顶部预留高度（避免拉高后盖住顶栏） */
const MOBILE_TOP_RESERVE = 150;
/** 桌面端为中央画布预留的最小宽度 */
const DESKTOP_CANVAS_MIN = 280;

/**
 * 将面板尺寸夹紧到合法区间内（导出供单元测试校验）
 */
export function clampPanelSize(value: number, min: number, max: number): number {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? Math.max(safeMin, max) : safeMin;
  if (!Number.isFinite(value)) return safeMin;
  return Math.round(Math.min(safeMax, Math.max(safeMin, value)));
}

function readStoredSize(key: string): number | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

function writeStoredSize(key: string, value: number): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, String(Math.round(value)));
  } catch {
    // 隐私模式或存储受限时静默忽略
  }
}

export interface UseResizablePanelOptions {
  /** 持久化存储键名（如 left / right） */
  storageKey: string;
  /** 桌面端默认宽度（px） */
  defaultDesktopWidth?: number;
  /** 桌面端最小宽度（px） */
  minDesktopWidth?: number;
  /** 桌面端最大宽度（px） */
  maxDesktopWidth?: number;
  /** 移动端默认高度占视口高度比例 */
  defaultMobileHeightRatio?: number;
  /** 移动端最小高度（px） */
  minMobileHeight?: number;
  /** 移动端向下拖拽低于此高度松手后自动关闭（px） */
  closeThreshold?: number;
  /** 桌面端可拖拽的内侧边缘位置 */
  edge: 'left' | 'right';
  /** 关闭回调（移动端下滑收起触发） */
  onClose?: () => void;
}

/**
 * 左右悬浮面板自定义大小 Hook：
 * - 移动端（< 1024px 底部抽屉）：顶部手柄上下拖拽调整高度，下滑超阈值自动收起，双击切换三档高度
 * - 桌面端（>= 1024px 侧边浮窗）：内侧边缘左右拖拽调整宽度，双击复位默认宽度
 * - 自动将用户尺寸偏好持久化到 localStorage
 */
export function useResizablePanel({
  storageKey,
  defaultDesktopWidth = 320,
  minDesktopWidth = 260,
  maxDesktopWidth = 520,
  defaultMobileHeightRatio = 0.52,
  minMobileHeight = 180,
  closeThreshold = 140,
  edge,
  onClose,
}: UseResizablePanelOptions) {
  const mobileKey = `cv_panel_size_${storageKey}_mobile`;
  const desktopKey = `cv_panel_size_${storageKey}_desktop`;

  const getViewport = () => {
    if (typeof window === 'undefined') {
      return { width: 1440, height: 900, isDesktop: true };
    }
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      isDesktop: window.innerWidth >= DESKTOP_BREAKPOINT,
    };
  };

  const getMobileMax = (vh: number) => Math.max(minMobileHeight, vh - MOBILE_TOP_RESERVE);
  const getDesktopMax = (vw: number) => Math.max(minDesktopWidth, Math.min(maxDesktopWidth, vw - DESKTOP_CANVAS_MIN));

  const [isDesktop, setIsDesktop] = useState<boolean>(() => getViewport().isDesktop);
  const [desktopWidth, setDesktopWidth] = useState<number>(() => {
    const vp = getViewport();
    const saved = readStoredSize(desktopKey);
    const maxW = vp.isDesktop ? getDesktopMax(vp.width) : maxDesktopWidth;
    return clampPanelSize(saved ?? defaultDesktopWidth, minDesktopWidth, maxW);
  });
  const [mobileHeight, setMobileHeight] = useState<number>(() => {
    const vp = getViewport();
    const saved = readStoredSize(mobileKey);
    const fallback = vp.isDesktop ? 420 : vp.height * defaultMobileHeightRatio;
    return clampPanelSize(saved ?? fallback, minMobileHeight, getMobileMax(vp.height));
  });

  // 拖拽中的临时高度（允许略低于 minMobileHeight 用于呈现下滑关闭阻尼反馈）
  const [previewMobileHeight, setPreviewMobileHeight] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    kind: 'mobile' | 'desktop';
    pointerId: number;
    startPos: number;
    startSize: number;
    latestSize: number;
  } | null>(null);

  // 监听视口变化，自动更新断点与当前端对应的尺寸边界
  useEffect(() => {
    const onResize = () => {
      const vp = getViewport();
      setIsDesktop(vp.isDesktop);
      if (vp.isDesktop) {
        setDesktopWidth((prev) => clampPanelSize(prev, minDesktopWidth, getDesktopMax(vp.width)));
      } else {
        setMobileHeight((prev) => clampPanelSize(prev, minMobileHeight, getMobileMax(vp.height)));
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [minDesktopWidth, maxDesktopWidth, minMobileHeight]);

  // 移动端：开始拖拽
  const handleMobilePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        kind: 'mobile',
        pointerId: e.pointerId,
        startPos: e.clientY,
        startSize: mobileHeight,
        latestSize: mobileHeight,
      };
      setIsDragging(true);
      setPreviewMobileHeight(mobileHeight);
    },
    [mobileHeight],
  );

  const handleMobilePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const st = dragStateRef.current;
      if (!st || st.kind !== 'mobile' || st.pointerId !== e.pointerId) return;
      e.preventDefault();
      const vp = getViewport();
      const deltaY = st.startPos - e.clientY;
      // 允许临时下探至 96px，提示用户继续下滑可关闭抽屉
      const next = clampPanelSize(st.startSize + deltaY, 96, getMobileMax(vp.height));
      st.latestSize = next;
      setPreviewMobileHeight(next);
    },
    [minMobileHeight],
  );

  const finishMobileDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const st = dragStateRef.current;
      if (!st || st.kind !== 'mobile' || st.pointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // 指针可能已被系统释放
      }
      const latest = st.latestSize;
      dragStateRef.current = null;
      setIsDragging(false);
      setPreviewMobileHeight(null);

      if (latest < closeThreshold && onClose) {
        onClose();
        return;
      }
      const vp = getViewport();
      const committed = clampPanelSize(latest, minMobileHeight, getMobileMax(vp.height));
      setMobileHeight(committed);
      writeStoredSize(mobileKey, committed);
    },
    [closeThreshold, minMobileHeight, mobileKey, onClose],
  );

  // 移动端：双击手柄在紧凑 / 默认 / 高屏三档间循环切换
  const handleMobileDoubleClick = useCallback(() => {
    const vp = getViewport();
    const maxH = getMobileMax(vp.height);
    const presets = [
      clampPanelSize(vp.height * 0.32, minMobileHeight, maxH),
      clampPanelSize(vp.height * defaultMobileHeightRatio, minMobileHeight, maxH),
      clampPanelSize(vp.height * 0.74, minMobileHeight, maxH),
    ];
    // 寻找当前高度之后的下一个档位
    let next = presets[0];
    for (const p of presets) {
      if (p > mobileHeight + 24) {
        next = p;
        break;
      }
    }
    setMobileHeight(next);
    writeStoredSize(mobileKey, next);
  }, [defaultMobileHeightRatio, minMobileHeight, mobileHeight, mobileKey]);

  // 桌面端：开始拖拽
  const handleDesktopPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        kind: 'desktop',
        pointerId: e.pointerId,
        startPos: e.clientX,
        startSize: desktopWidth,
        latestSize: desktopWidth,
      };
      setIsDragging(true);
    },
    [desktopWidth],
  );

  const handleDesktopPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const st = dragStateRef.current;
      if (!st || st.kind !== 'desktop' || st.pointerId !== e.pointerId) return;
      e.preventDefault();
      const vp = getViewport();
      const deltaX = edge === 'right' ? e.clientX - st.startPos : st.startPos - e.clientX;
      const next = clampPanelSize(st.startSize + deltaX, minDesktopWidth, getDesktopMax(vp.width));
      st.latestSize = next;
      setDesktopWidth(next);
    },
    [edge, minDesktopWidth, maxDesktopWidth],
  );

  const finishDesktopDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const st = dragStateRef.current;
      if (!st || st.kind !== 'desktop' || st.pointerId !== e.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // 忽略释放异常
      }
      const latest = st.latestSize;
      dragStateRef.current = null;
      setIsDragging(false);
      writeStoredSize(desktopKey, latest);
    },
    [desktopKey],
  );

  // 桌面端：双击拖拽条恢复默认宽度
  const handleDesktopDoubleClick = useCallback(() => {
    const vp = getViewport();
    const reset = clampPanelSize(defaultDesktopWidth, minDesktopWidth, getDesktopMax(vp.width));
    setDesktopWidth(reset);
    writeStoredSize(desktopKey, reset);
  }, [defaultDesktopWidth, desktopKey, minDesktopWidth, maxDesktopWidth]);

  const effectiveMobileHeight = previewMobileHeight ?? mobileHeight;
  const isNearClose = !isDesktop && previewMobileHeight !== null && previewMobileHeight < closeThreshold;

  const sizeStyle: CSSProperties = isDesktop
    ? { width: `${desktopWidth}px` }
    : { height: `${effectiveMobileHeight}px` };

  return {
    isDesktop,
    isDragging,
    isNearClose,
    desktopWidth,
    mobileHeight: effectiveMobileHeight,
    sizeStyle,
    mobileHandleProps: {
      onPointerDown: handleMobilePointerDown,
      onPointerMove: handleMobilePointerMove,
      onPointerUp: finishMobileDrag,
      onPointerCancel: finishMobileDrag,
      onDoubleClick: handleMobileDoubleClick,
    },
    desktopHandleProps: {
      onPointerDown: handleDesktopPointerDown,
      onPointerMove: handleDesktopPointerMove,
      onPointerUp: finishDesktopDrag,
      onPointerCancel: finishDesktopDrag,
      onDoubleClick: handleDesktopDoubleClick,
    },
  };
}
