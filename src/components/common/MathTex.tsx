import katex from 'katex';
import { useMemo } from 'react';

interface MathTexProps {
  tex: string;
  display?: boolean;
  className?: string;
}

/**
 * KaTeX 数学公式渲染组件（自动容错避免非法 LaTeX 崩溃）
 */
export function MathTex({ tex, display = false, className = '' }: MathTexProps) {
  const html = useMemo(() => {
    if (!tex) return '';
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
    } catch {
      return tex;
    }
  }, [tex, display]);

  if (display) {
    return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
  }
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
