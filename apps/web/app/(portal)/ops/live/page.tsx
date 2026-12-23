import type { Metadata } from 'next';
import { LiveSessions } from './sessions.tsx';

export const metadata: Metadata = { title: 'Live sessions' };

export default function Page() {
  return <LiveSessions />;
}
