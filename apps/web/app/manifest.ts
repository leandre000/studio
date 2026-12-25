import type { MetadataRoute } from 'next';

/** What a phone needs to put the studio on the home screen (FR-ENG-007). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'RCIL Learning Studio',
    short_name: 'RCIL Studio',
    description: 'Learn research by doing it.',
    start_url: '/studio',
    display: 'standalone',
    background_color: '#0d3c6b',
    theme_color: '#0d3c6b',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      // Some phones cut it to a circle, so nothing is near the edge.
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // What a long press on the icon offers. Staff go on to their own pages from any of these.
    shortcuts: [
      { name: 'Write', url: '/studio/workbook' },
      { name: 'Evidence', url: '/studio/evidence' },
      { name: 'Review queue', url: '/ops/queue' },
    ],
    // Shown by the browser when it asks whether to install the studio.
    screenshots: [
      {
        src: '/landing/home-blue.webp',
        sizes: '624x1280',
        type: 'image/webp',
        form_factor: 'narrow',
        label: 'Home, with what to do next',
      },
      {
        src: '/landing/wide-blue.webp',
        sizes: '1440x900',
        type: 'image/webp',
        form_factor: 'wide',
        label: 'Home on a computer',
      },
    ],
  };
}
