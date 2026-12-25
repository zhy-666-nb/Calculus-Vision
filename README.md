# Calculus Vision — 空间数学实验室

<p align="center">
  <strong>基于摄像头手势识别的交互式微积分可视化 Web 应用</strong><br />
  融合 Apple Vision Pro 空间交互质感与 Desmos 数学严谨性，全部视频推理均在浏览器本地完成
</p>

<p align="center">
  <a href="https://zhy-666-nb.github.io/Calculus-Vision/"><strong>在线体验（GitHub Pages）</strong></a>
</p>

<p align="center">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-38bdf8?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square" />
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-R3F-a855f7?style=flat-square" />
  <img alt="MediaPipe" src="https://img.shields.io/badge/MediaPipe-Tasks%20Vision-34d399?style=flat-square" />
</p>

---

## 一、核心特性

### 1. 空中手势绘图与双模式触发
- **捏合画（默认）**：拇指与食指像拿笔一样对捏即可空中绘出青蓝色发光曲线，松开自动平滑并拟合；实时捏合度进度条 + 光标脉动光环反馈。
- **食指直画（最省力）**：只伸出食指即可指哪画哪，收手或张开五指自动结束并拟合。
- 集成 **One-Euro Filter** 低延迟自适应防抖、240ms 松笔防抖缓冲、胸前 `[0.12, 0.88]` 舒适活动区映射以及紧实握拳防误触判定。
- 支持 **撤销、重绘、一键清空**（底部按钮 / 左侧按钮 / `Delete` 或 `Shift+C`），无摄像头环境下支持鼠标与触控无缝替代。

### 2. 真实多模型智能函数拟合
- 绝不使用预设函数假装识别：真实拟合 **一次、二次、三次/四次多项式、正弦、余弦、指数、对数、反比例、绝对值、两段分段函数**。
- 基于 **BIC（误差 + 复杂度）** 综合评分自动选型，限制三角函数最小有效周期防止局部波谷误拟合抛物线。
- 提供 **智能系数简化建议**（如 `0.98x² + 2.03x - 1.01` → `x² + 2x - 1`）、原始轨迹虚线对比、单值函数竖直检验提示，复杂曲线自动采用 **三次自然样条插值** 兜底。

### 3. 完整 10 手势状态机

| 手势 | 功能 |
| :--- | :--- |
| 食指移动 | 控制全息空间光标 |
| 拇指食指捏合 / 单指直画 | 空中绘制曲线、拖动切点、拖动积分上下限 |
| 张开手掌向右滑动 | 一键求导 |
| 张开手掌向左滑动 | 一键求不定积分 |
| 紧实握拳并保持 | 进入黎曼和可视化（左右移拳调矩形数量 `n`） |
| 五指张开并保持 | 暂停 / 恢复当前动画 |
| 双手拉开 / 靠近 | 放大 / 缩小坐标系 |
| 竖起大拇指保持 | 确认智能简化或操作 |
| 双手旋转 | 旋转三维旋转体视角 |

### 4. 微积分全链路可视化
- **求导演示**：自研 AST 符号求导 + 中文推导步骤 + 中心差分数值回检；支持 1~4 阶连续求导、割线动态趋近切线（`Δx → 0`）、实时斜率映射与导函数轨迹形成。
- **不定积分**：自研可解释规则 + Nerdamer CAS 求解，强制保留 **`+ C`**，支持常数滑动调节与原函数族平移对比；对 `exp(-x²)` 等无初等原函数的曲线明确提示并提供自适应数值积分曲线。
- **定积分与黎曼和**：左端点 / 右端点 / 中点取样，支持 `n = 1 ~ 10000`（超渲染上限时全量精确求和 + LOD 聚合包络保持 60 FPS），严格区分 **带符号定积分** 与 **实际几何面积**，正负贡献蓝红分色。
- **微积分基本定理（FTC）**：左右双联实时互动，拖动积分上限 `x` 直观验证 `F'(x) = f(x)`。

### 5. 三维旋转体可视化（Three.js / R3F）
- 支持任意两条函数 `f(x)`、`g(x)` 在 `[a, b]` 围成区域绕 **x 轴** 或 **y 轴** 旋转。
- 支持 **圆盘法、圆环法、柱壳法**、`0° ~ 360°` 动态展开、切片数量调节、剖面观察、单独检视某一微元 `dx`/`dy`，并同步对比两种积分方法的数值差值。
- 严格释放动态 `BufferGeometry` 与材质，防止 WebGL 显存泄漏。

### 6. 数学严谨性与隐私保障
- **严格定义域断段**：如 `1/x` 在 `x = 0` 强制断段并绘垂直渐近线，绝不跨越无定义区域连线。
- **精确符号识别**：自动识别整数、有理数分数、`pπ/q`（如 `π/3`、`2π/3`）等精确值。
- **纯本地隐私处理**：所有摄像头视频帧与 MediaPipe 21 点关键点推理**完全在浏览器本地完成**，绝不上传任何服务器。仓库内置 `hand_landmarker.task` 模型（约 7.5 MB），WASM 文件在 `npm install` 时通过 `postinstall` 自动从 `node_modules` 同步，支持离线运行。

---

## 二、技术栈

- **框架**：React 19 + TypeScript + Vite
- **视觉追踪**：MediaPipe Tasks Vision（本地 WASM + `hand_landmarker.task`）
- **三维与二维渲染**：Three.js / React Three Fiber / Drei + 高 DPI Canvas 2D
- **数学引擎**：Math.js + Nerdamer 2.1 + 自研符号/数值引擎 + Web Worker
- **公式与动效**：KaTeX + Framer Motion + Zustand + Tailwind CSS v4
- **测试**：Vitest

---

## 三、快速开始

> 注意：请勿直接双击打开源码 `index.html`（`file://` 协议会阻止模块化脚本并禁用摄像头权限），请通过以下方式启动本地 HTTP 服务。

```bash
git clone https://github.com/zhy-666-nb/Calculus-Vision.git
cd Calculus-Vision
npm install   # 会自动通过 postinstall 同步本地 MediaPipe WASM
npm run dev   # 启动开发服务器 http://localhost:5173/
```

**Windows 一键启动**：安装依赖后，直接双击项目根目录的 `start.bat`（或运行 `start.ps1`），服务就绪后将自动打开浏览器。

常用命令：

```bash
npm run dev       # 启动开发服务器
npm run typecheck # TypeScript 严格类型检查
npm test          # 运行 14 项自动化验收与回归测试
npm run build     # 构建生产包
```

### 快捷键替代（无摄像头同样可用）
- `D`：切换手绘工具 | `V`：切换平移工具
- `Space`：播放/暂停演示动画 | `R`：重置坐标系视窗
- `Ctrl+Z` / `Ctrl+Y`：撤销 / 重绘轨迹
- `Delete` / `Shift+C`：一键清空画布
- `F`：全屏沉浸模式

---

## 四、项目结构

```text
Calculus-Vision/
├── public/mediapipe/
│   └── hand_landmarker.task   # 本地手部关键点检测模型（约 7.5MB）
├── scripts/
│   └── sync-mediapipe.mjs     # 自动从 node_modules 同步 WASM 到 public/mediapipe/wasm
├── src/
│   ├── canvas/Graph2DEngine.ts# 高 DPI 60 FPS 二维数学渲染引擎
│   ├── components/
│   │   ├── common/MathTex.tsx
│   │   ├── layout/            # TopBar / LeftPanel / RightPanel / BottomDock / SettingsModal
│   │   ├── viewport/          # Graph2DCanvas / FTCViewport / SolidRevolutionView
│   │   └── vision/CameraPiP.tsx
│   ├── math/                  # 表达式、定义域、求导、积分、定积分、黎曼和、FTC、拟合、旋转体
│   ├── store/useLabStore.ts   # Zustand 全局状态管理与 localStorage 存档
│   ├── vision/                # One-Euro 滤波、手部追踪封装、10 手势状态机
│   └── workers/               # Web Worker 高开销计算线程
├── start.bat / start.ps1      # Windows 一键启动脚本
├── LICENSE                    # MIT License
└── package.json
```

---

## 五、验收测试覆盖（14 / 14 通过）

运行 `npm test` 覆盖以下全部核心断言与回归用例：

1. 带噪声抛物线点集真实拟合二次函数与智能系数简化（含防止低频正弦波过拟合 U 型抛物线回归测试）
2. `x²` 符号求导得到 `2x`（含中文步骤、二阶导数及 8 点中心差分回检）
3. `2x` 不定积分得到 `x² + C`（强制保留 `+C`，及 `exp(-x²)` 非初等原函数判定）
4. `x²` 在 `[0, 1]` 定积分精确为 `1/3`（含反向积分符号验证）
5. `sin(x)` 在 `[0, 2π]` 带符号积分为 `0`，几何面积为 `4`（正负贡献 `+2 / -2`）
6. `1/x` 严格在 `x = 0` 断段并识别垂直渐近线，绝不跨原点连线
7. `y = x` 在 `[0, 1]` 绕 `x` 轴旋转体积精确为 `π/3`
8. 同一区域绕 `y` 轴旋转体积精确为 `2π/3`
9. 柱壳法与圆盘/圆环法结果一致（含 `π/3`、`2π/3` 精确符号回归校验与 `[x, x²]` 圆环）
10. 无摄像头环境下核心数学与 `n = 10000` 黎曼和正常运行
11. 正弦、绝对值曲线拟合与折返非单值竖直检验
12. 微积分基本定理 FTC 累计值与导数关系一致
13. 手势状态机（捏合、拿笔式捏合不误判握拳、单指直画、紧实握拳、右滑求导、竖大拇指确认、双手缩放）
14. 一键清空画布并自动恢复添加新函数

---

## 六、开源协议

本项目基于 [MIT License](./LICENSE) 开源。
