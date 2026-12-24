import { useToast } from '@studio/ui';
import { useState } from 'react';
import { ApiError } from '../../../../lib/api.ts';
import type { Slot } from '../../../../lib/files.ts';
import { sendResource } from '../../../../lib/resources.ts';

/** Sends files to storage, several at once if somebody wants. `reload` reads the list again. */
export function useSending(reload: () => void) {
  const toast = useToast();
  /** How much of each file has been sent, in percent. */
  const [sending, setSending] = useState<ReadonlyMap<string, number>>(new Map());
  const send = async (slot: Slot, file: File) => {
    const show = (sent: number) => {
      setSending((all) => new Map(all).set(slot.id, Math.round((sent / file.size) * 100)));
    };
    show(0);
    reload();
    try {
      await sendResource(slot, file, show);
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      toast({ kind: 'problem', title: `${file.name} was not sent`, detail: problem.message });
    } finally {
      setSending((all) => new Map([...all].filter(([id]) => id !== slot.id)));
      reload();
    }
  };
  return { sending, send };
}
