import type { HTMLAttributes } from 'react';

export interface GlassCardProps extends HTMLAttributes<HTMLElement> {
  /** `lifted` rises on hover, `hero` is larger, `glow` marks the one thing to look at. */
  variant?: 'flat' | 'lifted' | 'hero' | 'glow';
  /** Give a `section` a name with `aria-labelledby`. */
  as?: 'div' | 'section' | 'article';
}

export function GlassCard({
  variant = 'flat',
  as: Element = 'div',
  className,
  ...rest
}: GlassCardProps) {
  return (
    <Element
      {...rest}
      className={['s-card', `s-card--${variant}`, className].filter(Boolean).join(' ')}
    />
  );
}
