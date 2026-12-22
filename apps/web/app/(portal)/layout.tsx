import type { ReactNode } from 'react';
import { PortalShell } from '../../components/portal-shell.tsx';

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <PortalShell>{children}</PortalShell>;
}
