import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, OrbitControls, Text } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useLabStore } from '../../store/useLabStore';
import type { RevolutionAxis, RevolutionConfig, RevolutionResult, RevolutionSliceElement } from '../../types/calculus';
import { MathTex } from '../common/MathTex';
import { formatNumber } from '../../math/symbolic';

/** 构建绕指定轴旋转 angleRad 的中空圆环/圆盘几何体（沿 axis 居中，厚度 thickness） */
function buildWasherGeometry(
  outerR: number,
  innerR: number,
  thickness: number,
  angleRad: number,
  radialSegments = 40,
): THREE.BufferGeometry {
  const safeR = Math.max(0.002, outerR);
  const safeIn = Math.max(0, Math.min(safeR - 0.001, innerR));
  const halfT = Math.max(0.002, thickness * 0.5);

  // 通过 LatheGeometry 构建（默认绕 Y 轴旋转）：截面点逆时针闭合
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(safeIn, -halfT),
    new THREE.Vector2(safeR, -halfT),
    new THREE.Vector2(safeR, halfT),
    new THREE.Vector2(safeIn, halfT),
    new THREE.Vector2(safeIn, -halfT),
  ];
  const phiLength = Math.max(0.02, Math.min(Math.PI * 2, angleRad));
  return new THREE.LatheGeometry(pts, Math.max(8, Math.round((radialSegments * phiLength) / (Math.PI * 2))), 0, phiLength);
}

/** 单个三维微元网格组件（自动 dispose 释放 WebGL 资源） */
function SliceMesh({
  slice,
  axis,
  methodKind,
  angleRad,
  highlighted,
  dimmed,
}: {
  slice: RevolutionSliceElement;
  axis: RevolutionAxis;
  methodKind: 'disk' | 'washer' | 'shell';
  angleRad: number;
  highlighted: boolean;
  dimmed: boolean;
}) {
  const geom = useMemo(() => {
    if (methodKind === 'shell') {
      // 柱壳：厚度为 thickness 的空心薄圆筒，长度为 height
      return buildWasherGeometry(slice.outerRadius, slice.innerRadius, Math.max(0.004, slice.height), angleRad, 44);
    }
    return buildWasherGeometry(slice.outerRadius, slice.innerRadius, Math.max(0.004, slice.thickness), angleRad, 44);
  }, [slice.outerRadius, slice.innerRadius, slice.thickness, slice.height, methodKind, angleRad]);

  useEffect(() => {
    return () => {
      geom.dispose();
    };
  }, [geom]);

  // 坐标朝向映射：LatheGeometry 默认绕 Y 轴旋转
  let position: [number, number, number] = [0, 0, 0];
  let rotation: [number, number, number] = [0, 0, 0];

  if (axis === 'y') {
    if (methodKind === 'shell') {
      const yMid = (slice.intervalStart + slice.intervalEnd) * 0.5;
      position = [0, yMid, 0];
      rotation = [0, 0, 0];
    } else {
      position = [0, slice.position, 0];
      rotation = [0, 0, 0];
    }
  } else {
    // 绕 x 轴：把 LatheGeometry 的 Y 轴转到 X 轴方向 (rotation z = -PI/2)
    if (methodKind === 'shell') {
      const xMid = (slice.intervalStart + slice.intervalEnd) * 0.5;
      position = [xMid, 0, 0];
      rotation = [0, 0, -Math.PI / 2];
    } else {
      position = [slice.position, 0, 0];
      rotation = [0, 0, -Math.PI / 2];
    }
  }

  const color = highlighted
    ? '#f59e0b'
    : methodKind === 'shell'
      ? '#34d399'
      : methodKind === 'washer'
        ? '#a855f7'
        : '#38bdf8';

  return (
    <mesh geometry={geom} position={position} rotation={rotation}>
      <meshPhysicalMaterial
        color={color}
        emissive={highlighted ? '#f59e0b' : color}
        emissiveIntensity={highlighted ? 0.45 : 0.08}
        transparent
        opacity={highlighted ? 0.92 : dimmed ? 0.14 : 0.42}
        roughness={0.22}
        metalness={0.18}
        side={THREE.DoubleSide}
        depthWrite={highlighted}
      />
    </mesh>
  );
}

/** 完整半透明旋转体外表面壳层 */
function ContinuousRevolutionShell({
  result,
  config,
  angleRad,
}: {
  result: RevolutionResult;
  config: RevolutionConfig;
  angleRad: number;
}) {
  const geom = useMemo(() => {
    if (result.upperSamples.length < 2) return null;
    const phiLength = Math.max(0.02, Math.min(Math.PI * 2, angleRad));
    const segs = Math.max(12, Math.round((56 * phiLength) / (Math.PI * 2)));

    if (config.axis === 'x') {
      const pts: THREE.Vector2[] = [];
      for (const p of result.upperSamples) {
        pts.push(new THREE.Vector2(Math.max(0.001, Math.abs(p.y)), p.x));
      }
      for (let i = result.lowerSamples.length - 1; i >= 0; i--) {
        const p = result.lowerSamples[i];
        pts.push(new THREE.Vector2(Math.max(0.001, Math.abs(p.y)), p.x));
      }
      if (pts.length > 0) pts.push(pts[0].clone());
      return new THREE.LatheGeometry(pts, segs, 0, phiLength);
    }

    // 绕 y 轴：截面轮廓为 (|x|, y)
    const pts: THREE.Vector2[] = [];
    for (const p of result.upperSamples) {
      pts.push(new THREE.Vector2(Math.max(0.001, Math.abs(p.x)), p.y));
    }
    for (let i = result.lowerSamples.length - 1; i >= 0; i--) {
      const p = result.lowerSamples[i];
      pts.push(new THREE.Vector2(Math.max(0.001, Math.abs(p.x)), p.y));
    }
    if (pts.length > 0) pts.push(pts[0].clone());
    return new THREE.LatheGeometry(pts, segs, 0, phiLength);
  }, [result.upperSamples, result.lowerSamples, config.axis, angleRad]);

  useEffect(() => {
    return () => {
      geom?.dispose();
    };
  }, [geom]);

  if (!geom || config.inspectSingleElement) return null;
  const rotation: [number, number, number] = config.axis === 'x' ? [0, 0, -Math.PI / 2] : [0, 0, 0];

  return (
    <mesh geometry={geom} rotation={rotation}>
      <meshPhysicalMaterial
        color="#38bdf8"
        transparent
        opacity={0.18}
        roughness={0.15}
        metalness={0.25}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

/** 二维原函数与封闭区域片（置于 z=0 平面，便于直观对齐微元） */
function PlanarRegion2D({ result }: { result: RevolutionResult }) {
  const geom = useMemo(() => {
    if (result.upperSamples.length < 2) return null;
    const shape = new THREE.Shape();
    shape.moveTo(result.upperSamples[0].x, result.upperSamples[0].y);
    for (let i = 1; i < result.upperSamples.length; i++) {
      shape.lineTo(result.upperSamples[i].x, result.upperSamples[i].y);
    }
    for (let i = result.lowerSamples.length - 1; i >= 0; i--) {
      shape.lineTo(result.lowerSamples[i].x, result.lowerSamples[i].y);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, [result.upperSamples, result.lowerSamples]);

  useEffect(() => {
    return () => {
      geom?.dispose();
    };
  }, [geom]);

  if (!geom) return null;
  return (
    <mesh geometry={geom} position={[0, 0, 0.005]}>
      <meshBasicMaterial color="#38bdf8" transparent opacity={0.34} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** 相机控制器（响应双手旋转手势 delta） */
function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const lastSeqRef = useRef(0);
  const { camera } = useThree();

  useFrame(() => {
    const delta = useLabStore.getState().cameraRotationDelta;
    if (delta.seq !== lastSeqRef.current) {
      lastSeqRef.current = delta.seq;
      const ctrl = controlsRef.current;
      if (ctrl) {
        const offset = camera.position.clone().sub(ctrl.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta -= delta.yaw;
        spherical.phi = Math.max(0.15, Math.min(Math.PI - 0.15, spherical.phi + delta.pitch));
        offset.setFromSpherical(spherical);
        camera.position.copy(ctrl.target).add(offset);
        ctrl.update();
      }
    }
  });

  return <OrbitControls ref={controlsRef} makeDefault enableDamping dampingFactor={0.07} minDistance={1.5} maxDistance={18} />;
}

/** 三维场景内容 */
function RevolutionScene() {
  const config = useLabStore((s) => s.revolutionConfig);
  const result = useLabStore((s) => s.revolutionResult);

  // 剖面模式自动截断到 240° 便于观察内部结构
  const effectiveAngleDeg = config.showCrossSection ? Math.min(240, config.angleDeg) : config.angleDeg;
  const angleRad = (effectiveAngleDeg * Math.PI) / 180;
  const activeKind = config.method === 'shell' ? 'shell' : result?.activeMethod.effectiveKind ?? 'disk';

  return (
    <>
      <color attach="background" args={['#05070b']} />
      <ambientLight intensity={0.65} />
      <directionalLight position={[6, 8, 6]} intensity={1.35} color="#e0f2fe" />
      <pointLight position={[-5, 3, -4]} intensity={0.9} color="#a855f7" />
      <pointLight position={[3, -4, 5]} intensity={0.7} color="#f59e0b" />

      <Grid
        position={[0, -0.02, 0]}
        args={[12, 12]}
        cellSize={0.5}
        cellThickness={0.5}
        cellColor="#1e293b"
        sectionSize={1}
        sectionThickness={1}
        sectionColor="#334155"
        fadeDistance={16}
        infiniteGrid
      />

      {/* 坐标轴线与标注 */}
      <group>
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[config.axis === 'x' ? 0.022 : 0.01, config.axis === 'x' ? 0.022 : 0.01, 7, 12]} />
          <meshBasicMaterial color={config.axis === 'x' ? '#fb7185' : '#475569'} />
        </mesh>
        <mesh position={[0, 0, 0]}>
          <cylinderGeometry args={[config.axis === 'y' ? 0.022 : 0.01, config.axis === 'y' ? 0.022 : 0.01, 7, 12]} />
          <meshBasicMaterial color={config.axis === 'y' ? '#34d399' : '#475569'} />
        </mesh>
        <Text position={[3.6, 0.25, 0]} fontSize={0.28} color="#fb7185">
          X
        </Text>
        <Text position={[0.25, 3.6, 0]} fontSize={0.28} color="#34d399">
          Y
        </Text>
        <Text position={[0, 0.2, 3.4]} fontSize={0.24} color="#64748b">
          Z
        </Text>
      </group>

      {/* 二维封闭区域 */}
      {result && !result.hasError && config.show2DRegion && <PlanarRegion2D result={result} />}

      {/* 切片微元渲染 */}
      {result &&
        !result.hasError &&
        result.slices.map((slice, idx) => {
          const isSelected = idx === Math.min(result.slices.length - 1, Math.max(0, config.selectedSliceIndex));
          if (config.inspectSingleElement && !isSelected) return null;
          return (
            <SliceMesh
              key={`${config.axis}_${activeKind}_${idx}`}
              slice={slice}
              axis={config.axis}
              methodKind={activeKind}
              angleRad={angleRad}
              highlighted={isSelected}
              dimmed={config.inspectSingleElement}
            />
          );
        })}

      {/* 完整半透明旋转体外壳 */}
      {result && !result.hasError && <ContinuousRevolutionShell result={result} config={config} angleRad={angleRad} />}

      <CameraRig />
    </>
  );
}

/**
 * 三维旋转体主视图组件
 */
export function SolidRevolutionView() {
  const config = useLabStore((s) => s.revolutionConfig);
  const result = useLabStore((s) => s.revolutionResult);
  const leftPanelOpen = useLabStore((s) => s.leftPanelOpen);
  const rightPanelOpen = useLabStore((s) => s.rightPanelOpen);
  const refreshRevolution = useLabStore((s) => s.refreshRevolution);
  const updateRevolutionConfig = useLabStore((s) => s.updateRevolutionConfig);

  useEffect(() => {
    if (!result) {
      void refreshRevolution();
    }
  }, [result, refreshRevolution]);

  const selectedIdx = result ? Math.min(Math.max(0, config.selectedSliceIndex), Math.max(0, result.slices.length - 1)) : 0;
  const activeSlice = result?.slices[selectedIdx];

  return (
    <div className="relative h-full w-full bg-[#05070b]">
      <Canvas
        camera={{ position: [3.4, 2.4, 4.2], fov: 42 }}
        gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
        dpr={[1, 2]}
      >
        <RevolutionScene />
      </Canvas>

      {/* 顶部悬浮信息胶囊：公式 + 当前选中微元高亮提示（移动端支持横向滚动不溢出） */}
      {result && !result.hasError && (
        <div className="cv-glass cv-no-scrollbar pointer-events-auto absolute top-[calc(3.65rem+env(safe-area-inset-top))] left-1/2 z-10 flex max-w-[calc(100vw-1.25rem)] -translate-x-1/2 items-center gap-3 overflow-x-auto whitespace-nowrap rounded-2xl px-3 py-1.5 text-[11px] lg:top-16 lg:gap-4 lg:px-4 lg:py-2 lg:text-xs">
          <div className="flex shrink-0 items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${config.axis === 'x' ? 'bg-rose-400' : 'bg-emerald-400'}`} />
            <span className="text-slate-300">绕 {config.axis.toUpperCase()} 轴</span>
          </div>
          <div className="h-4 w-px shrink-0 bg-white/15" />
          <MathTex tex={result.activeMethod.formulaLatex} className="shrink-0 text-sky-200" />
          <div className="h-4 w-px shrink-0 bg-white/15" />
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-slate-400">V =</span>
            <span className="font-mono font-semibold text-amber-300">
              {result.activeMethod.exact.exactText ?? formatNumber(result.activeMethod.volume, 5)}
            </span>
          </div>
        </div>
      )}

      {/* 左下角微元独立检视卡片（桌面端避让左侧面板；移动端有抽屉打开时自动隐藏） */}
      {activeSlice && (
        <div
          className={`cv-glass pointer-events-auto absolute bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-2.5 z-10 rounded-xl px-3 py-2 text-[11px] text-slate-300 transition-all duration-200 lg:bottom-20 lg:px-3.5 lg:py-2.5 ${
            leftPanelOpen || rightPanelOpen ? 'hidden lg:block' : 'block'
          } ${leftPanelOpen ? 'lg:left-[19.5rem]' : 'lg:left-4'}`}
        >
          <div className="mb-1 flex items-center gap-2 font-medium text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]" />
            <span>
              高亮微元 d{result?.activeMethod.variable ?? 'x'}（第 {selectedIdx + 1}/{result?.slices.length ?? 0} 片）
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono text-[10px]">
            <span className="text-slate-400">位置：</span>
            <span>{formatNumber(activeSlice.position, 3)}</span>
            <span className="text-slate-400">外半径 R：</span>
            <span>{formatNumber(activeSlice.outerRadius, 3)}</span>
            <span className="text-slate-400">内半径 r：</span>
            <span>{formatNumber(activeSlice.innerRadius, 3)}</span>
            <span className="text-slate-400">微元体积 dV：</span>
            <span className="text-amber-200">{formatNumber(activeSlice.volumeContribution, 5)}</span>
          </div>
          <button
            onClick={() => updateRevolutionConfig({ inspectSingleElement: !config.inspectSingleElement })}
            className={`mt-2 w-full rounded-lg border px-2 py-1 text-[10px] transition ${
              config.inspectSingleElement
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {config.inspectSingleElement ? '恢复显示全部旋转体' : '单独观察此微元'}
          </button>
        </div>
      )}
    </div>
  );
}
