import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcWasm = path.join(rootDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const destWasm = path.join(rootDir, 'public', 'mediapipe', 'wasm');

if (fs.existsSync(srcWasm)) {
  fs.mkdirSync(destWasm, { recursive: true });
  for (const file of fs.readdirSync(srcWasm)) {
    const srcFile = path.join(srcWasm, file);
    if (fs.statSync(srcFile).isFile()) {
      fs.copyFileSync(srcFile, path.join(destWasm, file));
    }
  }
  console.log('[MediaPipe] 已同步本地 WASM 文件至 public/mediapipe/wasm');
} else {
  console.warn('[MediaPipe] 未找到 node_modules/@mediapipe/tasks-vision/wasm，跳过同步');
}
