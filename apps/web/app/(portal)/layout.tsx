import type { ReactNode } from 'react';
import { preload } from 'react-dom';
import { PortalShell } from '../../components/portal-shell.tsx';

export default function PortalLayout({ children }: { children: ReactNode }) {
  // Asks who is signed in while the scripts still load, which saves a slow phone a round trip.
  preload('/api/v1/auth/session', { as: 'fetch', crossOrigin: 'anonymous' });
  return <PortalShell>{children}</PortalShell>;
}
