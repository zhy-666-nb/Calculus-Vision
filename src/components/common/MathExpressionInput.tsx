import { useEffect, useId, useRef, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { applyKeypadEdit, MATH_KEYPAD_KEYS, type KeypadKey } from '../../math/keypad';
import { toLatex } from '../../math/symbolic';
import { MathTex } from './MathTex';

// 全局轻量订阅，保证任意时刻最多只展开一个内联数学键盘
let activeKeypadId: string | null = null;
const keypadListeners = new Set<(id: string | null) => void>();

function setGlobalActiveKeypad(id: string | null): void {
  activeKeypadId = id;
  for (const listener of keypadListeners) {
    listener(id);
  }
}

export interface MathExpressionInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  prefix?: string;
  placeholder?: string;
  color?: string;
  error?: string;
  showPreview?: boolean;
  compact?: boolean;
  autoFocusPad?: boolean;
  testId?: string;
  ariaLabel?: string;
}

/**
 * 借鉴 calculus-lab 的一体化数学公式输入器：
 * - 左侧数学前缀 + 输入框 + 右侧内嵌数学键盘按钮
 * - 展开 6 列深空玻璃数学键盘时自动设置 inputMode="none"，避免手机系统软键盘遮挡画布
 * - 支持智能括号选区包裹与下方实时 KaTeX 渲染预览
 */
export function MathExpressionInput({
  value,
  onChange,
  prefix,
  placeholder = '输入函数，如 sin(x)',
  color = '#38bdf8',
  error,
  showPreview = true,
  compact = false,
  autoFocusPad = false,
  testId,
  ariaLabel = '函数表达式输入框',
}: MathExpressionInputProps) {
  const uid = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const padRef = useRef<HTMLDivElement | null>(null);
  const [padOpen, setPadOpen] = useState(false);

  // 订阅全局单键盘互斥状态
  useEffect(() => {
    const onChangeGlobal = (nextId: string | null) => {
      if (nextId !== uid) setPadOpen(false);
    };
    keypadListeners.add(onChangeGlobal);
    return () => {
      keypadListeners.delete(onChangeGlobal);
      if (activeKeypadId === uid) {
        activeKeypadId = null;
      }
    };
  }, [uid]);

  useEffect(() => {
    if (autoFocusPad) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [autoFocusPad]);

  const togglePad = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextOpen = !padOpen;
    setPadOpen(nextOpen);
    setGlobalActiveKeypad(nextOpen ? uid : null);

    if (nextOpen) {
      requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
        padRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      });
    } else {
      inputRef.current?.blur();
    }
  };

  const handleKeyPress = (key: KeypadKey) => {
    if (key.id === 'done') {
      setPadOpen(false);
      if (activeKeypadId === uid) setGlobalActiveKeypad(null);
      inputRef.current?.blur();
      return;
    }

    const input = inputRef.current;
    const selStart = input?.selectionStart ?? value.length;
    const selEnd = input?.selectionEnd ?? selStart;
    const result = applyKeypadEdit(value, selStart, selEnd, key);
    onChange(result.value);

    requestAnimationFrame(() => {
      if (!input) return;
      input.focus({ preventScroll: true });
      try {
        input.setSelectionRange(result.selectionStart, result.selectionEnd);
      } catch {
        // 某些浏览器在失焦瞬间可能拒绝设置选区
      }
    });
  };

  const previewLatex = value.trim() && !error ? toLatex(value.trim()) : '';

  return (
    <div className="w-full" onClick={(e) => e.stopPropagation()}>
      {/* 一体化输入盒 */}
      <div
        className={`relative flex items-center rounded-xl border bg-black/40 transition ${
          error
            ? 'border-rose-400/55 ring-1 ring-rose-400/20'
            : padOpen
              ? 'border-sky-400/65 ring-1 ring-sky-400/25'
              : 'border-white/12 focus-within:border-sky-400/55'
        } ${compact ? 'h-8' : 'h-9'}`}
      >
        {prefix && (
          <span className="shrink-0 select-none pl-2.5 pr-1 font-serif text-xs italic text-slate-400">
            {prefix}
          </span>
        )}
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && padOpen) {
              e.stopPropagation();
              setPadOpen(false);
              setGlobalActiveKeypad(null);
              inputRef.current?.blur();
            }
          }}
          inputMode={padOpen ? 'none' : 'text'}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={placeholder}
          aria-label={ariaLabel}
          data-testid={testId}
          className={`min-w-0 flex-1 bg-transparent pr-9 font-mono text-xs text-slate-100 placeholder:text-slate-500 outline-none ${
            prefix ? 'pl-0.5' : 'pl-2.5'
          }`}
        />
        <button
          type="button"
          onClick={togglePad}
          onPointerDown={(e) => e.preventDefault()}
          aria-label={`${ariaLabel} 数学键盘`}
          aria-expanded={padOpen}
          data-testid={testId ? `${testId}-keypad-toggle` : undefined}
          title={padOpen ? '收起数学键盘' : '展开数学键盘'}
          className={`absolute inset-y-0.5 right-0.5 flex w-8 items-center justify-center rounded-lg transition ${
            padOpen
              ? 'bg-sky-500/25 text-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.28)]'
              : 'text-slate-400 hover:bg-white/10 hover:text-sky-200'
          }`}
        >
          <Keyboard className="h-4 w-4" />
        </button>
      </div>

      {/* 实时 KaTeX 预览 / 错误提示 */}
      {error ? (
        <p className="mt-1 px-1 text-[10px] leading-snug text-rose-300">{error}</p>
      ) : (
        showPreview &&
        previewLatex && (
          <div
            className="cv-no-scrollbar mt-1 overflow-x-auto whitespace-nowrap px-1 text-[11px] leading-tight"
            style={{ color }}
          >
            <MathTex tex={previewLatex} />
          </div>
        )
      )}

      {/* 6 列触控友好内联数学键盘 */}
      {padOpen && (
        <div
          ref={padRef}
          data-testid={testId ? `${testId}-keypad` : 'math-keypad'}
          className="mt-2 grid grid-cols-6 gap-1 rounded-xl border border-white/12 bg-[#070b14]/95 p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
        >
          {MATH_KEYPAD_KEYS.map((k) => {
            const spanClass = k.span === 3 ? 'col-span-3' : k.span === 2 ? 'col-span-2' : '';
            const styleClass =
              k.variant === 'primary'
                ? 'border-sky-400/50 bg-sky-500/25 font-medium text-sky-100 hover:bg-sky-500/35'
                : k.variant === 'danger'
                  ? 'border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                  : k.variant === 'fn'
                    ? 'border-white/10 bg-white/[0.06] text-sky-200 hover:border-sky-400/40 hover:bg-sky-500/15'
                    : k.variant === 'op'
                      ? 'border-white/10 bg-white/[0.05] text-amber-200 hover:border-amber-400/35 hover:bg-amber-500/12'
                      : 'border-white/10 bg-white/[0.03] text-slate-100 hover:border-white/25 hover:bg-white/10';

            return (
              <button
                key={k.id}
                type="button"
                aria-label={k.ariaLabel ?? k.label}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => handleKeyPress(k)}
                className={`flex min-h-[38px] min-w-0 items-center justify-center rounded-lg border text-xs transition active:scale-95 sm:min-h-[34px] ${spanClass} ${styleClass}`}
              >
                {k.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
