'use client';

import { Button, useToast } from '@studio/ui';
import { Link2 } from 'lucide-react';

export function CopyLink({ path, about }: { path: string; about: string }) {
  const toast = useToast();
  const copy = async () => {
    const address = new URL(path, location.origin).href;
    try {
      await navigator.clipboard.writeText(address);
      toast({ kind: 'success', title: 'Link copied' });
    } catch {
      // Some browsers refuse. The address can still be copied by hand.
      toast({ kind: 'problem', title: 'Copy this link yourself', detail: address });
    }
  };
  return (
    <Button
      icon={<Link2 size={20} strokeWidth={1.75} aria-hidden />}
      aria-label={`Copy link to ${about}`}
      onClick={() => void copy()}
    >
      Copy link
    </Button>
  );
}
