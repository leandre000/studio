'use client';

import { createContext, use } from 'react';
import type { Session } from '../lib/session.ts';

interface PortalSession {
  session: Session;
  /** Updates what is on screen after a change was saved. */
  update: (change: Partial<Session>) => void;
}

export const PortalSessionContext = createContext<PortalSession | null>(null);

export function usePortalSession(): PortalSession {
  const value = use(PortalSessionContext);
  if (!value) throw new Error('usePortalSession needs a PortalShell above it');
  return value;
}
