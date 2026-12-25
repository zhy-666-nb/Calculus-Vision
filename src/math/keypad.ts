/**
 * 内联数学键盘键值定义与智能光标插入/选区包裹逻辑
 */

export interface KeypadKey {
  id: string;
  label: string;
  insert?: string;
  wrapFn?: boolean; // 插入 fn() 并在有选区时自动包裹选中内容，无选区时光标落入括号中央
  span?: 2 | 3;     // 跨列数
  variant?: 'default' | 'fn' | 'op' | 'danger' | 'primary';
  ariaLabel?: string;
}

export const MATH_KEYPAD_KEYS: KeypadKey[] = [
  // 第 1 行：变量与常用幂/根号
  { id: 'x', label: 'x', insert: 'x', variant: 'fn' },
  { id: 'pi', label: 'π', insert: 'pi', variant: 'fn' },
  { id: 'e', label: 'e', insert: 'e', variant: 'fn' },
  { id: 'sqrt', label: '√', insert: 'sqrt()', wrapFn: true, variant: 'fn', ariaLabel: '平方根' },
  { id: 'sq', label: '□²', insert: '^2', variant: 'fn', ariaLabel: '平方' },
  { id: 'pow', label: '^', insert: '^', variant: 'fn', ariaLabel: '乘方' },

  // 第 2 行：常用初等函数
  { id: 'sin', label: 'sin', insert: 'sin()', wrapFn: true, variant: 'fn' },
  { id: 'cos', label: 'cos', insert: 'cos()', wrapFn: true, variant: 'fn' },
  { id: 'tan', label: 'tan', insert: 'tan()', wrapFn: true, variant: 'fn' },
  { id: 'ln', label: 'ln', insert: 'ln()', wrapFn: true, variant: 'fn' },
  { id: 'exp', label: 'exp', insert: 'exp()', wrapFn: true, variant: 'fn' },
  { id: 'abs', label: 'abs', insert: 'abs()', wrapFn: true, variant: 'fn', ariaLabel: '绝对值' },

  // 第 3 行：数字与乘除退格
  { id: '7', label: '7', insert: '7' },
  { id: '8', label: '8', insert: '8' },
  { id: '9', label: '9', insert: '9' },
  { id: 'div', label: '÷', insert: '/', variant: 'op' },
  { id: 'mul', label: '×', insert: '*', variant: 'op' },
  { id: 'bksp', label: '⌫', variant: 'op', ariaLabel: '退格删除' },

  // 第 4 行：数字与加减倒数
  { id: '4', label: '4', insert: '4' },
  { id: '5', label: '5', insert: '5' },
  { id: '6', label: '6', insert: '6' },
  { id: 'sub', label: '−', insert: '-', variant: 'op' },
  { id: 'add', label: '+', insert: '+', variant: 'op' },
  { id: 'inv', label: '1/x', insert: '1/x', variant: 'op', ariaLabel: '倒数' },

  // 第 5 行：数字与括号
  { id: '1', label: '1', insert: '1' },
  { id: '2', label: '2', insert: '2' },
  { id: '3', label: '3', insert: '3' },
  { id: 'lparen', label: '(', insert: '(', variant: 'op' },
  { id: 'rparen', label: ')', insert: ')', variant: 'op' },
  { id: '0', label: '0', insert: '0' },

  // 第 6 行：小数点、立方、清空与完成
  { id: 'dot', label: '.', insert: '.' },
  { id: 'cube', label: '□³', insert: '^3', variant: 'fn', ariaLabel: '立方' },
  { id: 'clear', label: '清空', variant: 'danger', ariaLabel: '清空当前输入框' },
  { id: 'done', label: '完成', span: 3, variant: 'primary', ariaLabel: '收起数学键盘' },
];

export interface KeypadEditResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * 纯函数：根据当前输入框内容与选区计算按键操作后的新内容与光标位置
 */
export function applyKeypadEdit(
  currentValue: string,
  selStart: number,
  selEnd: number,
  key: KeypadKey,
): KeypadEditResult {
  const start = Math.max(0, Math.min(currentValue.length, selStart));
  const end = Math.max(start, Math.min(currentValue.length, selEnd));

  if (key.id === 'clear') {
    return { value: '', selectionStart: 0, selectionEnd: 0 };
  }

  if (key.id === 'bksp') {
    if (start === end) {
      if (start === 0) return { value: currentValue, selectionStart: 0, selectionEnd: 0 };
      const next = currentValue.slice(0, start - 1) + currentValue.slice(end);
      return { value: next, selectionStart: start - 1, selectionEnd: start - 1 };
    }
    const next = currentValue.slice(0, start) + currentValue.slice(end);
    return { value: next, selectionStart: start, selectionEnd: start };
  }

  const rawInsert = key.insert ?? '';
  if (!rawInsert) {
    return { value: currentValue, selectionStart: start, selectionEnd: end };
  }

  const before = currentValue.slice(0, start);
  const selected = currentValue.slice(start, end);
  const after = currentValue.slice(end);

  if (key.wrapFn && rawInsert.endsWith('()')) {
    const fnPrefix = rawInsert.slice(0, -1); // 例如 "sin("
    if (selected.length > 0) {
      const inserted = `${fnPrefix}${selected})`;
      const nextCursor = start + inserted.length;
      return {
        value: before + inserted + after,
        selectionStart: nextCursor,
        selectionEnd: nextCursor,
      };
    }
    const nextCursor = start + rawInsert.length - 1;
    return {
      value: before + rawInsert + after,
      selectionStart: nextCursor,
      selectionEnd: nextCursor,
    };
  }

  const nextCursor = start + rawInsert.length;
  return {
    value: before + rawInsert + after,
    selectionStart: nextCursor,
    selectionEnd: nextCursor,
  };
}
