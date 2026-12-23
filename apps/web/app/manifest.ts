import type { MetadataRoute } from 'next';

/** What a phone needs to put the studio on the home screen (FR-ENG-007). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'RCIL Learning Studio',
    short_name: 'Studio',
    description: 'Learn research by doing it.',
    start_url: '/studio',
    display: 'standalone',
    background_color: '#0f172a',
    theme_color: '#0f172a',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      // Some phones cut it to a circle, so nothing is near the edge.
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
