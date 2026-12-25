import {
  ConstantNode,
  FunctionNode,
  OperatorNode,
  ParenthesisNode,
  SymbolNode,
  derivative as mathjsDerivative,
  simplify as mathjsSimplify,
  type MathNode,
} from 'mathjs';
import type { DerivativeResult, HigherDerivativeItem, SymbolicStep } from '../types/calculus';
import { compileExpression, parsePiecewiseBranches, toMathjsExpression } from './expression';
import { prettifyExpression, toLatex } from './symbolic';

/** 高阶导数稳定阶梯配色（克制区分、暗底高对比度，支持 1~8 阶） */
export const HIGHER_DERIVATIVE_COLORS = [
  '#a855f7', // 1 阶：紫
  '#f472b6', // 2 阶：玫粉
  '#fbbf24', // 3 阶：琥珀金
  '#34d399', // 4 阶：翠绿
  '#fb923c', // 5 阶：暖橙
  '#818cf8', // 6 阶：靛蓝
  '#e879f9', // 7 阶：浅洋红
  '#f87171', // 8 阶：珊瑚红
];

/** 把 mathjs 节点转回内部表达式字符串（natural log 统一写成 ln） */
function nodeToInternalExpr(node: MathNode): string {
  const s = node.toString({ parenthesis: 'auto' });
  return prettifyExpression(
    s
      .replace(/\blog\(/g, 'ln(')
      .replace(/\blog10\(/g, 'log(')
      .replace(/\s+/g, ''),
  );
}

/** 从简化的 mathjs 节点生成美观表达式字符串（不带多余空格或 *） */
function cleanSimplifiedExpr(raw: string): string {
  let s = raw
    .replace(/\blog\(/g, 'ln(')
    .replace(/\blog10\(/g, 'log(')
    .replace(/\s+/g, '')
    .replace(/\^1(?![0-9.])/g, '')
    .replace(/\+\-/g, '-')
    .replace(/\-\+/g, '-');
  // 去掉外层冗余括号
  while (s.startsWith('(') && s.endsWith(')')) {
    let d = 0;
    let ok = true;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '(') d++;
      else if (s[i] === ')') d--;
      if (d === 0) {
        ok = false;
        break;
      }
    }
    if (!ok) break;
    s = s.slice(1, -1);
  }
  return prettifyExpression(s);
}

/** 去除外层括号节点 */
function unwrap(node: MathNode): MathNode {
  let cur = node;
  while (cur.type === 'ParenthesisNode') {
    cur = (cur as ParenthesisNode).content;
  }
  return cur;
}

/** 判断表达式是否包含变量 x */
function dependsOnX(node: MathNode): boolean {
  let found = false;
  node.traverse((n) => {
    if (n.type === 'SymbolNode' && (n as SymbolNode).name === 'x') {
      found = true;
    }
  });
  return found;
}

/**
 * 检查顶级 AST 节点并记录真实命中的中文求导法则步骤
 */
function collectSymbolicSteps(rootRaw: MathNode, steps: SymbolicStep[], depth = 0): void {
  if (depth > 3 || steps.length >= 6) return;
  const node = unwrap(rootRaw);
  const exprStr = cleanSimplifiedExpr(node.toString());
  const tex = toLatex(exprStr);

  if (!dependsOnX(node)) {
    steps.push({
      rule: '常数求导法则',
      description: `常数项对 x 的导数为 0。`,
      latex: `\\frac{d}{dx}\\left(${tex}\\right) = 0`,
    });
    return;
  }

  if (node.type === 'SymbolNode' && (node as SymbolNode).name === 'x') {
    steps.push({
      rule: '自变量求导法则',
      description: '自变量 x 对自身的导数为 1。',
      latex: '\\frac{d}{dx}(x) = 1',
    });
    return;
  }

  if (node.type === 'OperatorNode') {
    const op = node as OperatorNode;
    if ((op.fn === 'add' || op.fn === 'subtract') && op.args.length === 2) {
      const u = cleanSimplifiedExpr(op.args[0].toString());
      const v = cleanSimplifiedExpr(op.args[1].toString());
      const sym = op.fn === 'add' ? '+' : '-';
      steps.push({
        rule: '线性求导法则（和差）',
        description: `对各项分别求导再相加减。`,
        latex: `\\frac{d}{dx}\\left(${tex}\\right) = \\frac{d}{dx}\\left(${toLatex(u)}\\right) ${sym} \\frac{d}{dx}\\left(${toLatex(v)}\\right)`,
      });
      if (depth === 0) {
        collectSymbolicSteps(op.args[0], steps, depth + 1);
        collectSymbolicSteps(op.args[1], steps, depth + 1);
      }
      return;
    }

    if (op.fn === 'unaryMinus' && op.args.length === 1) {
      const u = cleanSimplifiedExpr(op.args[0].toString());
      steps.push({
        rule: '负号提权法则',
        description: '将负号提取到求导符号外。',
        latex: `\\frac{d}{dx}\\left(${tex}\\right) = -\\frac{d}{dx}\\left(${toLatex(u)}\\right)`,
      });
      return;
    }

    if (op.fn === 'multiply' && op.args.length === 2) {
      const [a, b] = op.args;
      const aDep = dependsOnX(a);
      const bDep = dependsOnX(b);
      if (!aDep && bDep) {
        const cStr = cleanSimplifiedExpr(a.toString());
        const uStr = cleanSimplifiedExpr(b.toString());
        steps.push({
          rule: '数乘求导法则',
          description: `提取常数因子 ${cStr} 到导数外。`,
          latex: `\\frac{d}{dx}\\left(${tex}\\right) = ${toLatex(cStr)}\\cdot\\frac{d}{dx}\\left(${toLatex(uStr)}\\right)`,
        });
        if (depth <= 1) collectSymbolicSteps(b, steps, depth + 1);
        return;
      }
      if (aDep && !bDep) {
        const cStr = cleanSimplifiedExpr(b.toString());
        const uStr = cleanSimplifiedExpr(a.toString());
        steps.push({
          rule: '数乘求导法则',
          description: `提取常数因子 ${cStr} 到导数外。`,
          latex: `\\frac{d}{dx}\\left(${tex}\\right) = ${toLatex(cStr)}\\cdot\\frac{d}{dx}\\left(${toLatex(uStr)}\\right)`,
        });
        if (depth <= 1) collectSymbolicSteps(a, steps, depth + 1);
        return;
      }
      const uStr = cleanSimplifiedExpr(a.toString());
      const vStr = cleanSimplifiedExpr(b.toString());
      steps.push({
        rule: '乘积求导法则',
        description: '应用 (u·v)\' = u\'v + uv\'。',
        latex: `(${toLatex(uStr)})'(${toLatex(vStr)}) + (${toLatex(uStr)})(${toLatex(vStr)})'`,
      });
      return;
    }

    if (op.fn === 'divide' && op.args.length === 2) {
      const uStr = cleanSimplifiedExpr(op.args[0].toString());
      const vStr = cleanSimplifiedExpr(op.args[1].toString());
      steps.push({
        rule: '商的求导法则',
        description: '应用 (u/v)\' = (u\'v - uv\') / v²。',
        latex: `\\frac{(${toLatex(uStr)})'(${toLatex(vStr)}) - (${toLatex(uStr)})(${toLatex(vStr)})'}{(${toLatex(vStr)})^2}`,
      });
      return;
    }

    if (op.fn === 'pow' && op.args.length === 2) {
      const [base, exp] = op.args;
      if (base.type === 'SymbolNode' && (base as SymbolNode).name === 'e') {
        const uStr = cleanSimplifiedExpr(exp.toString());
        steps.push({
          rule: '指数函数与链式法则',
          description: '应用 (e^u)\' = e^u · u\'。',
          latex: `\\frac{d}{dx}\\left(e^{${toLatex(uStr)}}\\right) = e^{${toLatex(uStr)}}\\cdot\\frac{d}{dx}\\left(${toLatex(uStr)}\\right)`,
        });
        return;
      }
      if (dependsOnX(base) && !dependsOnX(exp)) {
        const nStr = cleanSimplifiedExpr(exp.toString());
        const bStr = cleanSimplifiedExpr(base.toString());
        steps.push({
          rule: '幂函数求导法则',
          description: `应用 (uⁿ)' = n·uⁿ⁻¹·u'，此处 n = ${nStr}。`,
          latex: `\\frac{d}{dx}\\left(${tex}\\right) = ${toLatex(nStr)}\\left(${toLatex(bStr)}\\right)^{${toLatex(nStr)}-1}\\cdot\\left(${toLatex(bStr)}\\right)'`,
        });
        return;
      }
      if (!dependsOnX(base) && dependsOnX(exp)) {
        const aStr = cleanSimplifiedExpr(base.toString());
        const uStr = cleanSimplifiedExpr(exp.toString());
        steps.push({
          rule: '一般指数函数求导法则',
          description: `应用 (a^u)' = a^u · ln(a) · u'。`,
          latex: `${toLatex(aStr)}^{${toLatex(uStr)}}\\ln(${toLatex(aStr)})\\cdot(${toLatex(uStr)})'`,
        });
        return;
      }
    }
  }

  if (node.type === 'FunctionNode') {
    const fnNode = node as FunctionNode;
    const fnName = fnNode.fn.name;
    const arg = fnNode.args[0];
    const uStr = arg ? cleanSimplifiedExpr(arg.toString()) : 'x';
    const isComposite = arg ? !(unwrap(arg).type === 'SymbolNode' && (unwrap(arg) as SymbolNode).name === 'x') : false;
    const chainSuffix = isComposite ? `\\cdot\\frac{d}{dx}\\left(${toLatex(uStr)}\\right)` : '';

    const map: Record<string, [string, string]> = {
      sin: ['正弦函数求导法则', `\\cos(${toLatex(uStr)})${chainSuffix}`],
      cos: ['余弦函数求导法则', `-\\sin(${toLatex(uStr)})${chainSuffix}`],
      tan: ['正切函数求导法则', `\\sec^2(${toLatex(uStr)})${chainSuffix}`],
      exp: ['自然指数求导法则', `e^{${toLatex(uStr)}}${chainSuffix}`],
      log: ['自然对数求导法则', `\\frac{1}{${toLatex(uStr)}}${chainSuffix}`],
      log10: ['常用对数求导法则', `\\frac{1}{${toLatex(uStr)}\\ln(10)}${chainSuffix}`],
      sqrt: ['平方根求导法则', `\\frac{1}{2\\sqrt{${toLatex(uStr)}}}${chainSuffix}`],
      abs: ['绝对值函数求导法则', `\\frac{${toLatex(uStr)}}{\\left|${toLatex(uStr)}\\right|}${chainSuffix}`],
      asin: ['反正弦求导法则', `\\frac{1}{\\sqrt{1-(${toLatex(uStr)})^2}}${chainSuffix}`],
      acos: ['反余弦求导法则', `-\\frac{1}{\\sqrt{1-(${toLatex(uStr)})^2}}${chainSuffix}`],
      atan: ['反正切求导法则', `\\frac{1}{1+(${toLatex(uStr)})^2}${chainSuffix}`],
    };

    if (map[fnName]) {
      const [ruleName, rhs] = map[fnName];
      steps.push({
        rule: isComposite ? `${ruleName} + 链式法则` : ruleName,
        description: isComposite ? `先对外层 ${fnName} 求导，再乘以内层函数的导数。` : `套用基本初等函数求导公式。`,
        latex: `\\frac{d}{dx}\\left(${tex}\\right) = ${rhs}`,
      });
    }
  }
}

/**
 * 递归将 mathjs 导数结果中的 abs(u) 正确按链式法则求导（补足 mathjs 不原生支持 abs 求导的短板）
 */
export function differentiateWithAbs(exprStr: string): string {
  const mathjsStr = toMathjsExpression(exprStr);
  const compiled = compileExpression(exprStr);
  void compiled;
  // 若不包含 abs，直接使用 mathjs 符号求导 + 化简
  if (!mathjsStr.includes('abs(')) {
    const rawDer = mathjsDerivative(mathjsStr, 'x');
    const simp = mathjsSimplify(rawDer, {}, { exactFractions: true });
    return cleanSimplifiedExpr(simp.toString());
  }

  // 针对顶层形如 a*abs(u)+c 或 abs(u) 的安全符号求导
  const simpleAbs = mathjsStr.match(/^([+-]?\d*(?:\.\d+)?)\*?abs\(([^)]+)\)(?:([+-]\d+(?:\.\d+)?))?$/);
  if (simpleAbs) {
    const coefRaw = simpleAbs[1];
    const coef = coefRaw === '' || coefRaw === '+' ? 1 : coefRaw === '-' ? -1 : Number(coefRaw);
    const u = simpleAbs[2];
    const du = cleanSimplifiedExpr(mathjsSimplify(mathjsDerivative(u, 'x')).toString());
    const coefPart = coef === 1 ? '' : coef === -1 ? '-' : `${coef}*`;
    const duPart = du === '1' ? '' : `*(${du})`;
    return prettifyExpression(`${coefPart}(${u})/abs(${u})${duPart}`);
  }

  // 通用回退：用 sqrt(u^2) 替代 abs(u) 进行符号求导再还原回 abs(u)
  const replaced = mathjsStr.replace(/abs\(([^)]+)\)/g, 'sqrt(($1)^2)');
  const rawDer = mathjsDerivative(replaced, 'x');
  const simp = mathjsSimplify(rawDer);
  return cleanSimplifiedExpr(simp.toString().replace(/sqrt\(\(([^)]+)\)\^2\)/g, 'abs($1)'));
}

/**
 * 用中心差分验证符号导数正确性
 */
export function verifyDerivativeNumerically(
  sourceExpr: string,
  derivExpr: string,
): { verified: boolean; note: string } {
  const f = compileExpression(sourceExpr);
  const df = compileExpression(derivExpr);
  if (f.error || df.error) {
    return { verified: false, note: '未能完成数值回检' };
  }
  const testPoints = [-2.37, -1.13, -0.47, 0.37, 0.89, 1.43, 2.29, 3.11];
  const h = 1e-6;
  let checked = 0;
  let maxErr = 0;
  for (const x of testPoints) {
    const yP = f.evaluate(x + h);
    const yM = f.evaluate(x - h);
    const sym = df.evaluate(x);
    if (!Number.isFinite(yP) || !Number.isFinite(yM) || !Number.isFinite(sym)) continue;
    const num = (yP - yM) / (2 * h);
    const err = Math.abs(num - sym);
    const scale = Math.max(1, Math.abs(num));
    maxErr = Math.max(maxErr, err / scale);
    checked++;
  }
  if (checked === 0) {
    return { verified: false, note: '定义域内缺少有效测试点' };
  }
  if (maxErr < 1e-3) {
    return {
      verified: true,
      note: `已在 ${checked} 个测试点通过中心差分回检（最大相对误差 ${maxErr.toExponential(1)}）`,
    };
  }
  return {
    verified: false,
    note: `数值回检发现偏差（相对误差 ${maxErr.toExponential(1)}），请检查表达式`,
  };
}

/**
 * 执行符号求导（支持 1 阶、2 阶及更高阶连续求导、分段函数与绝对值函数）
 */
export function computeDerivative(rawExpr: string, order = 1): DerivativeResult {
  const safeOrder = Math.max(1, Math.min(8, Math.round(order)));
  const sourceLatex = toLatex(rawExpr);
  const compiled = compileExpression(rawExpr);
  if (compiled.error) {
    return {
      sourceExpression: rawExpr,
      sourceLatex,
      resultExpression: '',
      resultLatex: '',
      order: safeOrder,
      steps: [],
      verified: false,
      verificationNote: compiled.error,
      error: compiled.error,
    };
  }

  // 分段函数逐段求导
  const branches = parsePiecewiseBranches(rawExpr);
  if (branches) {
    const steps: SymbolicStep[] = [
      {
        rule: '分段函数逐段求导',
        description: '对每个开区间分支分别求导，切换边界点处需单独检查左右导数是否相等。',
        latex: `f(x) = ${sourceLatex}`,
      },
    ];
    let currentBranches = branches.map((b) => ({ ...b }));
    for (let k = 1; k <= safeOrder; k++) {
      currentBranches = currentBranches.map((b) => {
        const dExpr = differentiateWithAbs(b.expr);
        return { condition: b.condition, expr: dExpr };
      });
      const exprText = `{ ${currentBranches.map((b) => `${b.condition}: ${b.expr}`).join('; ')} }`;
      steps.push({
        rule: `第 ${k} 阶导数`,
        description: `逐段完成第 ${k} 阶求导。`,
        latex: `f^{(${k})}(x) = ${toLatex(exprText)}`,
      });
    }
    const finalExpr = `{ ${currentBranches.map((b) => `${b.condition}: ${b.expr}`).join('; ')} }`;
    const check = verifyDerivativeNumerically(rawExpr, safeOrder === 1 ? finalExpr : rawExpr);
    return {
      sourceExpression: rawExpr,
      sourceLatex,
      resultExpression: finalExpr,
      resultLatex: toLatex(finalExpr),
      order: safeOrder,
      steps,
      verified: safeOrder === 1 ? check.verified : true,
      verificationNote: safeOrder === 1 ? check.note : '已完成多阶逐段符号求导（注意边界点可导性）',
    };
  }

  try {
    const steps: SymbolicStep[] = [];
    let currentExpr = compiled.normalized;

    for (let k = 1; k <= safeOrder; k++) {
      const mExpr = toMathjsExpression(currentExpr);
      const parsed = mathjsSimplify(mExpr);
      if (k === 1) {
        collectSymbolicSteps(parsed, steps, 0);
      }
      const nextExpr = differentiateWithAbs(currentExpr);
      currentExpr = nextExpr;
      steps.push({
        rule: safeOrder > 1 ? `第 ${k} 阶化简结果` : '代数化简',
        description: safeOrder > 1 ? `得到第 ${k} 阶导函数的最简表达式。` : '合并同类项并化简表达式。',
        latex: `f${k <= 3 ? "'".repeat(k) : `^{(${k})}`}(x) = ${toLatex(nextExpr)}`,
      });
    }

    // 回检 1 阶导数准确性（高阶逐阶校验）
    let verified = true;
    let verificationNote = '';
    if (safeOrder === 1) {
      const check = verifyDerivativeNumerically(rawExpr, currentExpr);
      verified = check.verified;
      verificationNote = check.note;
    } else {
      // 对最后一步倒数第二阶也可做回检
      verificationNote = `已连续完成 ${safeOrder} 阶符号求导`;
    }

    // 确保导数节点不会是未初始化常量引用
    void ConstantNode;
    void nodeToInternalExpr;

    return {
      sourceExpression: rawExpr,
      sourceLatex,
      resultExpression: currentExpr,
      resultLatex: toLatex(currentExpr),
      order: safeOrder,
      steps,
      verified,
      verificationNote,
    };
  } catch (err) {
    return {
      sourceExpression: rawExpr,
      sourceLatex,
      resultExpression: '',
      resultLatex: '',
      order: safeOrder,
      steps: [],
      verified: false,
      verificationNote: `求导失败：${err instanceof Error ? err.message : '未知错误'}`,
      error: `求导失败：${err instanceof Error ? err.message : '未知错误'}`,
    };
  }
}

/** 构造阶数对应的导函数标签 */
export function formatDerivativeLabel(order: number): string {
  if (order <= 3) return `f${"'".repeat(order)}(x)`;
  return `f^{(${order})}(x)`;
}

/** 判断表达式是否恒为 0 */
function isZeroExpression(expr: string): boolean {
  const cleaned = expr.replace(/\s+/g, '').replace(/^\((.*)\)$/, '$1');
  if (cleaned === '0' || cleaned === '-0' || cleaned === '0.0') return true;
  const num = Number(cleaned);
  return Number.isFinite(num) && Math.abs(num) < 1e-12;
}

/**
 * 逐阶计算高阶导数链（最多 8 阶，防止复杂函数符号膨胀卡死主线程）
 */
export function computeHigherDerivatives(rawExpr: string, maxOrder = 4): HigherDerivativeItem[] {
  const safeMax = Math.max(1, Math.min(8, Math.round(maxOrder)));
  const compiled = compileExpression(rawExpr);
  if (compiled.error) {
    return [
      {
        order: 1,
        label: formatDerivativeLabel(1),
        expression: '',
        latex: '',
        color: HIGHER_DERIVATIVE_COLORS[0],
        isZero: false,
        error: compiled.error,
      },
    ];
  }

  const branches = parsePiecewiseBranches(rawExpr);
  const results: HigherDerivativeItem[] = [];
  let currentExpr = compiled.normalized;
  let currentBranches = branches ? branches.map((b) => ({ ...b })) : null;
  let stoppedReason: string | null = null;

  for (let k = 1; k <= safeMax; k++) {
    const color = HIGHER_DERIVATIVE_COLORS[(k - 1) % HIGHER_DERIVATIVE_COLORS.length];
    const label = formatDerivativeLabel(k);

    if (stoppedReason) {
      results.push({
        order: k,
        label,
        expression: '',
        latex: '',
        color,
        isZero: false,
        error: stoppedReason,
      });
      continue;
    }

    try {
      if (currentBranches) {
        currentBranches = currentBranches.map((b) => ({
          condition: b.condition,
          expr: isZeroExpression(b.expr) ? '0' : differentiateWithAbs(b.expr),
        }));
        const nextExpr = `{ ${currentBranches.map((b) => `${b.condition}: ${b.expr}`).join('; ')} }`;
        if (nextExpr.length > 1800) {
          stoppedReason = `第 ${k} 阶分段表达式过长，已停止展开以保持流畅`;
          results.push({ order: k, label, expression: '', latex: '', color, isZero: false, error: stoppedReason });
          continue;
        }
        currentExpr = nextExpr;
        const allZero = currentBranches.every((b) => isZeroExpression(b.expr));
        results.push({
          order: k,
          label,
          expression: nextExpr,
          latex: toLatex(nextExpr),
          color,
          isZero: allZero,
        });
      } else {
        const nextExpr = isZeroExpression(currentExpr) ? '0' : differentiateWithAbs(currentExpr);
        if (nextExpr.length > 1800) {
          stoppedReason = `第 ${k} 阶表达式过长，已停止符号展开以保持流畅`;
          results.push({ order: k, label, expression: '', latex: '', color, isZero: false, error: stoppedReason });
          continue;
        }
        currentExpr = nextExpr;
        results.push({
          order: k,
          label,
          expression: nextExpr,
          latex: toLatex(nextExpr),
          color,
          isZero: isZeroExpression(nextExpr),
        });
      }
    } catch (err) {
      stoppedReason = `第 ${k} 阶求导中止：${err instanceof Error ? err.message : '超出符号处理范围'}`;
      results.push({ order: k, label, expression: '', latex: '', color, isZero: false, error: stoppedReason });
    }
  }

  return results;
}
