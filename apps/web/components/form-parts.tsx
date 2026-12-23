'use client';

import { Button, type ButtonProps } from '@studio/ui';
import { Check, CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { LaterLink } from './later-link.tsx';

export function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="s-h1">{title}</h1>
      {children && <p className="s-muted">{children}</p>}
    </div>
  );
}

/** The one main action of the screen. */
export function MainAction(props: Omit<ButtonProps, 'variant' | 'fullWidth'>) {
  return <Button {...props} variant="primary" fullWidth />;
}

export function GhostLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <LaterLink href={href} className="s-btn s-btn--ghost">
      {children}
    </LaterLink>
  );
}

export function MainLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <LaterLink href={href} className="s-btn s-btn--primary">
      {children}
    </LaterLink>
  );
}

/** For a problem with the whole form. Problems with one field are shown at the field. */
export function FormError({ children }: { children: string | undefined }) {
  return (
    <div role="alert">
      {children && (
        <p className="s-error">
          <CircleAlert size={16} strokeWidth={2} aria-hidden />
          {children}
        </p>
      )}
    </div>
  );
}

export function PasswordRules({ password }: { password: string }) {
  const isLongEnough = password.length >= 12;
  return (
    <ul className="s-small s-muted flex flex-col gap-1">
      <li className={`flex items-center gap-2 ${isLongEnough ? 'text-ok' : ''}`}>
        <Check size={16} aria-hidden className={isLongEnough ? '' : 'opacity-40'} />
        12 characters or more
        {isLongEnough && <span className="sr-only">, done</span>}
      </li>
      <li className="flex items-center gap-2">
        <Check size={16} aria-hidden className="opacity-40" />
        Checked against known leaks when you continue
      </li>
    </ul>
  );
}
