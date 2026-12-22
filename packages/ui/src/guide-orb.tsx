export interface GuideOrbProps {
  state?: 'idle' | 'thinking' | 'success';
  /** In pixels, if not the usual 56. */
  size?: number;
}

/** Decoration only: what the guide says must always be in text beside it. */
export function GuideOrb({ state = 'idle', size }: GuideOrbProps) {
  return (
    <span
      className="s-orb"
      data-state={state}
      style={size === undefined ? undefined : { width: size, height: size }}
      aria-hidden
    />
  );
}
