import type { Metadata } from 'next';
import { PulseFeed } from './feed.tsx';

export const metadata: Metadata = { title: 'Pulse' };

export default function Page() {
  return <PulseFeed />;
}
