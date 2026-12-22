'use client';

import { Button, Dialog, GlassCard, Input, useToast } from '@studio/ui';
import { MFA_REQUIRED_ROLES, type Role } from '@studio/shared';
import { Mail, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { callApi } from '../../lib/api.ts';
import { useAction } from '../../lib/hooks.ts';
import { Avatar } from '../avatar.tsx';
import { FormError } from '../form-parts.tsx';
import { usePortalSession } from '../portal-session.tsx';

const ROLE_NAMES: Record<Role, string> = {
  student: 'Research trainee',
  reviewer: 'Reviewer',
  course_lead: 'Course lead',
  admin: 'Administrator',
  funder: 'Funder',
};

export function Profile() {
  const { session, update } = usePortalSession();
  const toast = useToast();
  const { user } = session;
  const [fullName, setFullName] = useState(user.fullName);
  const { pending, error, onSubmit } = useAction(async () => {
    const saved = fullName.trim();
    await callApi('PATCH', '/me', { fullName: saved });
    update({ user: { ...user, fullName: saved } });
    toast({ kind: 'success', title: 'Your name is saved' });
  });
  return (
    <GlassCard as="section" aria-labelledby="profile" className="flex flex-col gap-5 p-5 sm:p-7">
      <div className="flex items-center gap-4">
        <Avatar name={user.fullName} large />
        <div className="min-w-0">
          <h2 id="profile" className="s-h2">
            {user.fullName}
          </h2>
          <p className="s-small s-muted">
            {session.roles.map((role) => ROLE_NAMES[role]).join(', ')}
          </p>
        </div>
      </div>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        <Input
          label="Name shown on your work"
          autoComplete="name"
          required
          maxLength={200}
          value={fullName}
          onChange={(event) => {
            setFullName(event.target.value);
          }}
          error={error?.field('fullName')}
        />
        <FormError>{error?.summary}</FormError>
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Saving...">
          Save changes
        </Button>
      </form>
      <div>
        <Row
          icon={<Mail size={24} strokeWidth={1.75} aria-hidden />}
          title="Email"
          text={user.email}
        >
          <ChangeEmail />
        </Row>
        <TwoStep />
      </div>
    </GlassCard>
  );
}

function Row({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="border-line flex items-center gap-4 border-t py-4">
      {icon}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="s-small s-muted break-words">{text}</p>
      </div>
      {children}
    </div>
  );
}

function ChangeEmail() {
  const [isOpen, setIsOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const toast = useToast();
  const { pending, error, onSubmit } = useAction(async () => {
    await callApi('POST', '/auth/email/change', { email, password });
    setIsOpen(false);
    setEmail('');
    setPassword('');
    toast({
      kind: 'info',
      title: 'Check your new inbox',
      detail: 'Your address changes once you open the link we sent there.',
    });
  });
  return (
    <Dialog
      open={isOpen}
      onOpenChange={setIsOpen}
      trigger={<Button variant="ghost">Change</Button>}
      title="Change your email"
      description="We will send a link to the new address. Until you open it, you keep signing in with the old one."
      actions={
        <Button
          type="submit"
          form="change-email"
          variant="primary"
          loading={pending}
          loadingLabel="Sending..."
        >
          Send the link
        </Button>
      }
    >
      <form id="change-email" method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        <Input
          label="New email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          error={error?.field('email')}
        />
        <Input
          label="Your password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          error={error?.field('password')}
        />
        <FormError>{error?.summary}</FormError>
      </form>
    </Dialog>
  );
}

function TwoStep() {
  const { session } = usePortalSession();
  const isRequired = session.roles.some((role) => MFA_REQUIRED_ROLES.some((r) => r === role));
  const icon = <ShieldCheck size={24} strokeWidth={1.75} aria-hidden />;
  if (isRequired) {
    return <Row icon={icon} title="Two-step sign-in" text="On. Staff accounts always need it." />;
  }
  return (
    <Row
      icon={icon}
      title="Two-step sign-in"
      text={session.mfaEnabled ? 'On. You can turn it off.' : 'Off. Optional for you.'}
    >
      {session.mfaEnabled ? (
        <TurnOffTwoStep />
      ) : (
        <Link href="/two-step/set-up" className="s-btn s-btn--ghost shrink-0">
          Turn on
        </Link>
      )}
    </Row>
  );
}

function TurnOffTwoStep() {
  const { update } = usePortalSession();
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPassword] = useState('');
  const toast = useToast();
  const { pending, error, onSubmit } = useAction(async () => {
    await callApi('POST', '/auth/mfa/off', { password });
    update({ mfaEnabled: false });
    toast({ kind: 'success', title: 'Two-step sign-in is off' });
  });
  return (
    <Dialog
      open={isOpen}
      onOpenChange={setIsOpen}
      trigger={<Button variant="ghost">Turn off</Button>}
      title="Turn off two-step sign-in?"
      description="Your password alone will open your account. Your recovery codes stop working."
      actions={
        <Button
          type="submit"
          form="turn-off"
          variant="danger"
          loading={pending}
          loadingLabel="Turning off..."
        >
          Turn it off
        </Button>
      }
    >
      <form id="turn-off" method="post" onSubmit={onSubmit} className="flex flex-col gap-5">
        <Input
          label="Your password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          error={error?.field('password')}
        />
        <FormError>{error?.summary}</FormError>
      </form>
    </Dialog>
  );
}
