import type { NextConfig } from 'next';

const config: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  // Each page loads only the parts of these that it uses.
  experimental: { optimizePackageImports: ['@studio/ui', 'radix-ui'] },
  // The browser only ever talks to this site, so the session cookie stays first-party (TDB 1.5).
  // eslint-disable-next-line @typescript-eslint/require-await -- Next.js asks for a promise.
  rewrites: async () => [
    {
      source: '/api/v1/:path*',
      destination: `${process.env['API_ORIGIN'] ?? 'http://localhost:4000'}/api/v1/:path*`,
    },
  ],
};

export default config;
