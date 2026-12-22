import type { ReactNode } from 'react';

export interface SkeletonProps {
  /** Match the shape of what is coming, so the page does not jump. */
  shape?: 'text' | 'block' | 'circle';
  width?: number | string;
  height?: number | string;
}

/** One grey shape. Put it in a `Loading` so screen readers are told what is happening. */
export function Skeleton({ shape = 'text', width, height }: SkeletonProps) {
  return (
    <span className={`s-skeleton s-skeleton--${shape}`} style={{ width, height }} aria-hidden />
  );
}

export function Loading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status">
      <span className="s-sr-only">{label}</span>
      {children}
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  /** What will appear here, and how to get it started. */
  children: ReactNode;
  /** The one thing to do next. */
  action?: ReactNode;
  art?: ReactNode;
  headingLevel?: 2 | 3;
}

export function EmptyState({ title, children, action, art, headingLevel = 2 }: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="s-empty">
      {art}
      <Heading className="s-h2">{title}</Heading>
      <p className="s-empty__text">{children}</p>
      {action}
    </div>
  );
}
