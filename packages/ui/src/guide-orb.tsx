export interface GuideOrbProps {
  state?: 'idle' | 'thinking' | 'success';
  size?: number;
}

/** Decoration only: what the guide says must always be in text beside it. */
export function GuideOrb({ state = 'idle', size = 56 }: GuideOrbProps) {
  return (
    <span className="s-orb" data-state={state} style={{ width: size, height: size }} aria-hidden />
  );
}
