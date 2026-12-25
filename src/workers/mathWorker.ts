import type { FitResult, Point2D, RevolutionConfig, RevolutionResult, RiemannMethod, RiemannResult } from '../types/calculus';
import { fitCurveFromPoints } from '../math/curveFitter';
import { computeRevolution } from '../math/revolution';
import { computeRiemannSum } from '../math/riemann';

export type WorkerRequest =
  | { id: number; type: 'fit'; points: Point2D[] }
  | { id: number; type: 'riemann'; expr: string; a: number; b: number; n: number; method: RiemannMethod }
  | { id: number; type: 'revolution'; config: RevolutionConfig };

export type WorkerResponse =
  | { id: number; type: 'fit'; result: FitResult }
  | { id: number; type: 'riemann'; result: RiemannResult }
  | { id: number; type: 'revolution'; result: RevolutionResult }
  | { id: number; type: 'error'; message: string };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'fit') {
      const result = fitCurveFromPoints(msg.points);
      self.postMessage({ id: msg.id, type: 'fit', result } satisfies WorkerResponse);
    } else if (msg.type === 'riemann') {
      const result = computeRiemannSum(msg.expr, msg.a, msg.b, msg.n, msg.method);
      self.postMessage({ id: msg.id, type: 'riemann', result } satisfies WorkerResponse);
    } else if (msg.type === 'revolution') {
      const result = computeRevolution(msg.config);
      self.postMessage({ id: msg.id, type: 'revolution', result } satisfies WorkerResponse);
    }
  } catch (err) {
    self.postMessage({
      id: msg.id,
      type: 'error',
      message: err instanceof Error ? err.message : '后台数学计算失败',
    } satisfies WorkerResponse);
  }
};
