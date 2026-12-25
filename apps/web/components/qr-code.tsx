import { encode } from 'uqr';

/** Drawn here in the browser, so what it holds is never sent anywhere. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { border: 3 });
  const path = data
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      className="border-line size-60 max-w-full rounded-xl border"
      shapeRendering="crispEdges"
    >
      {/* Always dark on white. Many phones cannot read it the other way round. */}
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
