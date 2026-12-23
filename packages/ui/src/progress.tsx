import { useState, type ReactNode } from 'react';

interface ProgressProps {
  /** What is being measured, such as "Outcomes verified". */
  label: string;
  value: number;
  max?: number;
  /** How screen readers say the value, such as "7 of 12". Defaults to a percentage. */
  valueText?: string;
}

function percentOf(value: number, max: number): number {
  return max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
}

function progressAttributes({ label, value, max = 100, valueText }: ProgressProps) {
  const percent = percentOf(value, max);
  return {
    role: 'progressbar',
    'aria-label': label,
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': Math.round(percent),
    'aria-valuetext': valueText ?? `${String(Math.round(percent))}%`,
  } as const;
}

/** Show the number in words nearby too: the bar alone is hard to read precisely. */
export function ProgressBar(props: ProgressProps) {
  const percent = percentOf(props.value, props.max ?? 100);
  return (
    <div className="s-bar" {...progressAttributes(props)}>
      <div
        className="s-bar__fill"
        style={{ transform: `translateX(${String(percent - 100)}%)` }}
        data-empty={percent === 0 || undefined}
      />
    </div>
  );
}

export interface ProgressRingProps extends ProgressProps {
  /** Shown in the middle, such as "7/12". */
  children?: ReactNode;
  size?: number;
  /** Lights up on reaching 25, 50, 75 and 100 percent while somebody watches (FR-ENG-003). */
  flashes?: boolean;
}

const RING_WIDTH = 10;

export function ProgressRing({
  children,
  size = 96,
  flashes = false,
  ...props
}: ProgressRingProps) {
  const percent = percentOf(props.value, props.max ?? 100);
  const quarter = Math.floor(percent / 25);
  const [reached, setReached] = useState({ quarter, flash: 0 });
  if (quarter !== reached.quarter) {
    setReached({ quarter, flash: reached.flash + (quarter > reached.quarter ? 1 : 0) });
  }
  const circle = {
    cx: size / 2,
    cy: size / 2,
    r: (size - RING_WIDTH) / 2,
    fill: 'none',
    strokeWidth: RING_WIDTH,
  };
  return (
    <div className="s-ring" style={{ width: size, height: size }} {...progressAttributes(props)}>
      <svg width={size} height={size} aria-hidden>
        <circle {...circle} className="s-ring__track" />
        <circle
          {...circle}
          className="s-ring__fill"
          pathLength={100}
          strokeDasharray="100 200"
          strokeDashoffset={100 - percent}
          data-empty={percent === 0 || undefined}
        />
        {flashes && reached.flash > 0 && (
          // A new key starts the animation again.
          <circle key={reached.flash} {...circle} className="s-ring__flash" />
        )}
      </svg>
      <span className="s-ring__value">{children}</span>
    </div>
  );
}
