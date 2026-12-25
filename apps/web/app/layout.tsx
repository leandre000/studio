import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'RCIL Learning Studio', template: '%s · RCIL Learning Studio' },
  robots: { index: false },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icon.svg', type: 'image/svg+xml' },
      '/icon-192.png',
    ],
    apple: '/icon-180.png',
  },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Has to run before anything is drawn, so it cannot load later like other scripts. */}
        {/* The studio has dark themes of its own. Dark Reader hides the logo and other drawings. */}
        <meta name="darkreader-lock" />
        <script src="/theme.js" nonce={nonce} suppressHydrationWarning />
      </head>
      <body>{children}</body>
    </html>
  );
}
