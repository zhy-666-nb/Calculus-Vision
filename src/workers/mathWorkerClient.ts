import type { FitResult, Point2D, RevolutionConfig, RevolutionResult, RiemannMethod, RiemannResult } from '../types/calculus';
import { fitCurveFromPoints } from '../math/curveFitter';
import { computeRevolution } from '../math/revolution';
import { computeRiemannSum } from '../math/riemann';
import type { WorkerRequest, WorkerResponse } from './mathWorker';

let workerInstance: Worker | null = null;
let seqId = 1;
const pending = new Map<number, { resolve: (val: unknown) => void; reject: (err: Error) => void }>();

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./mathWorker.ts', import.meta.url), { type: 'module' });
      workerInstance.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const res = event.data;
        const entry = pending.get(res.id);
        if (!entry) return;
        pending.delete(res.id);
        if (res.type === 'error') {
          entry.reject(new Error(res.message));
        } else {
          entry.resolve(res.result);
        }
      };
      workerInstance.onerror = () => {
        workerInstance?.terminate();
        workerInstance = null;
      };
    } catch {
      workerInstance = null;
    }
  }
  return workerInstance;
}

function dispatch<T>(payload: Omit<WorkerRequest, 'id'>, fallback: () => T): Promise<T> {
  const w = getWorker();
  if (!w) {
    return Promise.resolve(fallback());
  }
  const id = seqId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: (v) => resolve(v as T),
      reject,
    });
    try {
      w.postMessage({ ...payload, id });
    } catch {
      pending.delete(id);
      resolve(fallback());
    }
  });
}

export function fitCurveAsync(points: Point2D[]): Promise<FitResult> {
  return dispatch<FitResult>({ type: 'fit', points } as Omit<WorkerRequest, 'id'>, () => fitCurveFromPoints(points));
}

export function computeRiemannAsync(
  expr: string,
  a: number,
  b: number,
  n: number,
  method: RiemannMethod,
): Promise<RiemannResult> {
  return dispatch<RiemannResult>(
    { type: 'riemann', expr, a, b, n, method } as Omit<WorkerRequest, 'id'>,
    () => computeRiemannSum(expr, a, b, n, method),
  );
}

export function computeRevolutionAsync(config: RevolutionConfig): Promise<RevolutionResult> {
  return dispatch<RevolutionResult>(
    { type: 'revolution', config } as Omit<WorkerRequest, 'id'>,
    () => computeRevolution(config),
  );
}
