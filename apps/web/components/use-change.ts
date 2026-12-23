'use client';

import { useToast } from '@studio/ui';
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../lib/api.ts';

/**
 * Runs changes one after another, in the order they were asked for, says when one failed, and
 * asks each time how things are now.
 */
export function useChange(onChanged: () => void) {
  const toast = useToast();
  const [waiting, setWaiting] = useState(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback(
    (work: () => Promise<unknown>) => {
      setWaiting((count) => count + 1);
      queue.current = queue.current
        .then(work)
        .catch((error: unknown) => {
          if (!(error instanceof ApiError)) throw error;
          toast({ kind: 'problem', title: 'That did not work', detail: error.message });
        })
        .finally(() => {
          setWaiting((count) => count - 1);
          onChanged();
        });
    },
    [toast, onChanged],
  );
  return { pending: waiting > 0, run };
}
