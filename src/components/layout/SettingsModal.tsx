import { X } from 'lucide-react';
import { useLabStore } from '../../store/useLabStore';

const GESTURE_TABLE = [
  ['食指移动', '控制空间光标'],
  ['拇指食指捏合', '空中绘制曲线 / 拖动'],
  ['张开手掌向右滑动', '一键求导'],
  ['张开手掌向左滑动', '一键求不定积分'],
  ['握拳并保持 / 左右移动', '进入黎曼和 / 调整矩形数量 n'],
  ['五指张开并保持', '暂停 / 恢复当前动画'],
  ['双手拉开', '放大坐标系'],
  ['双手靠近', '缩小坐标系'],
  ['竖起大拇指', '确认智能简化或操作'],
  ['双手旋转', '旋转三维旋转体视角'],
];

/**
 * 设置与手势速查弹窗
 */
export function SettingsModal() {
  const open = useLabStore((s) => s.settingsOpen);
  const setOpen = useLabStore((s) => s.setSettingsOpen);
  const gs = useLabStore((s) => s.gestureSettings);
  const update = useLabStore((s) => s.updateGestureSettings);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="cv-glass-strong max-h-[86vh] w-full max-w-xl overflow-y-auto cv-scroll rounded-3xl p-6 text-xs text-slate-200">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">手势与实验室设置</h2>
            <p className="text-[11px] text-slate-400">所有摄像头视频均在浏览器本地推理，绝不上传服务器。</p>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div>
            <div className="mb-1 flex justify-between">
              <span className="text-slate-300">手势灵敏度</span>
              <span className="font-mono text-sky-300">{gs.sensitivity.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={gs.sensitivity}
              onChange={(e) => update({ sensitivity: Number(e.target.value) })}
              className="cv-slider"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between">
              <span className="text-slate-300">手势触发冷却时间</span>
              <span className="font-mono text-purple-300">{gs.cooldownMs} ms</span>
            </div>
            <input
              type="range"
              min={400}
              max={2000}
              step={50}
              value={gs.cooldownMs}
              onChange={(e) => update({ cooldownMs: Number(e.target.value) })}
              className="cv-slider cv-slider-purple"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={gs.mirrorCamera}
                onChange={(e) => update({ mirrorCamera: e.target.checked })}
                className="accent-sky-500"
              />
              <span>镜像修正左右方向</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={gs.showSkeleton}
                onChange={(e) => update({ showSkeleton: e.target.checked })}
                className="accent-sky-500"
              />
              <span>叠加手部骨骼关键点</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={gs.showCameraPiP}
                onChange={(e) => update({ showCameraPiP: e.target.checked })}
                className="accent-sky-500"
              />
              <span>显示右下角摄像头窗</span>
            </label>
          </div>
        </div>

        <h3 className="mt-5 mb-2 text-xs font-semibold text-slate-200">手势映射速查表</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {GESTURE_TABLE.map(([gesture, action]) => (
            <div
              key={gesture}
              className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2 text-[11px]"
            >
              <span className="text-sky-200">{gesture}</span>
              <span className="text-slate-400">{action}</span>
            </div>
          ))}
        </div>

        <h3 className="mt-5 mb-2 text-xs font-semibold text-slate-200">键盘快捷键（无摄像头替代）</h3>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-400">
          <div><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">D</kbd> 切换手绘工具</div>
          <div><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">V</kbd> 切换平移工具</div>
          <div><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">Space</kbd> 播放/暂停动画</div>
          <div><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">R</kbd> 重置坐标系视窗</div>
          <div><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">Ctrl+Z</kbd> 撤销轨迹</div>
          <div><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">Delete / Shift+C</kbd> 一键清空</div>
          <div><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">F11 / F</kbd> 全屏沉浸</div>
        </div>
      </div>
    </div>
  );
}
