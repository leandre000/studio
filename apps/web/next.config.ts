import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  // For a container: only the files that the website needs to run. Vercel has a way of its own.
  ...(process.env['FOR_CONTAINER'] && {
    output: 'standalone',
    outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  }),
  reactStrictMode: true,
  images: { unoptimized: true },
  // Each page loads only the parts of these that it uses.
  experimental: { optimizePackageImports: ['@studio/ui', 'radix-ui'] },
  // Pages get their headers in proxy.ts, which these files do not pass.
  // eslint-disable-next-line @typescript-eslint/require-await -- Next.js asks for a promise.
  headers: async () =>
    ['/_next/static/:path*', '/pdf/:path*'].map((source) => ({
      source,
      headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }],
    })),
  // The browser only ever talks to this site, so the session cookie stays first-party (TDB 1.5).
  // eslint-disable-next-line @typescript-eslint/require-await -- Next.js asks for a promise.
  rewrites: async () => [
    // Render, which stands in front, cannot pass on "/" itself (render.yaml).
    { source: '/welcome', destination: '/' },
    {
      source: '/api/v1/:path*',
      destination: `${process.env['API_ORIGIN'] ?? 'http://localhost:4000'}/api/v1/:path*`,
    },
  ],
};

export default config;
