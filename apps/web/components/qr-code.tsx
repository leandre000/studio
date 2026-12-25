import { useEffect, useRef } from 'react';
import { encode } from 'uqr';

/** Enough for a sharp picture on every screen. */
const DOTS = 8;

/**
 * Drawn here in the browser, so what it holds is never sent anywhere. As a picture, not as shapes:
 * extensions that make pages dark paint shapes black, and black on black cannot be scanned.
 */
export function QrCode({ text, label }: { text: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!canvas.current || !context) return;
    const { data, size } = encode(text, { border: 3 });
    canvas.current.width = size * DOTS;
    canvas.current.height = size * DOTS;
    // Always dark on white. Many phones cannot read it the other way round.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size * DOTS, size * DOTS);
    context.fillStyle = '#000';
    for (const [y, row] of data.entries()) {
      for (const [x, isDark] of row.entries()) {
        if (isDark) context.fillRect(x * DOTS, y * DOTS, DOTS, DOTS);
      }
    }
  }, [text]);
  return (
    <div role="img" aria-label={label} className="border-line size-60 max-w-full border">
      <canvas ref={canvas} className="block h-full w-full" />
    </div>
  );
}
