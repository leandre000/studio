'use client';

import { useEffect, useState } from 'react';

const DRAW_AFTER_MS = 200;

/** The landscape behind a page. The words come first, also on a slow connection. */
export function Scene({ className }: { className: string }) {
  const [isDrawn, setIsDrawn] = useState(false);
  useEffect(() => {
    const later = setTimeout(() => {
      setIsDrawn(true);
    }, DRAW_AFTER_MS);
    return () => {
      clearTimeout(later);
    };
  }, []);
  return (
    <svg aria-hidden className={className}>
      {isDrawn && <use href="/scene.svg#river" />}
    </svg>
  );
}
