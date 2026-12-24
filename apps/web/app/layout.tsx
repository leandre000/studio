import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'RCIL Learning Studio', template: '%s · RCIL Learning Studio' },
  robots: { index: false },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, '/icon-192.png'],
    apple: '/icon-180.png',
  },
};

const IS_TEST_SITE = process.env['TEST_DATA_ONLY'] === 'true';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Has to run before anything is drawn, so it cannot load later like other scripts. */}
        <script src="/theme.js" nonce={nonce} suppressHydrationWarning />
      </head>
      <body>
        {IS_TEST_SITE && (
          <p className="test-site no-print">
            Test site. Nothing here is real, and it may be deleted.
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
