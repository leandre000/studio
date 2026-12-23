import type { Metadata } from 'next';
import { Offline } from './offline.tsx';

export const metadata: Metadata = { title: 'Offline' };

/** `public/sw.js` shows this page at any address of the studio when there is no connection. */
export default function Page() {
  return <Offline />;
}
