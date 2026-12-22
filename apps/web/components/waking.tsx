'use client';

import { Button, GuideOrb } from '@studio/ui';
import type { ApiError } from '../lib/api.ts';
import { FormError } from './form-parts.tsx';

/** Shown while the first answer is on its way, which can take a while after a quiet spell. */
export function Waking({ error }: { error: ApiError | undefined }) {
  if (error) {
    return (
      <div className="flex flex-col items-start gap-4">
        <FormError>{error.message}</FormError>
        <Button
          variant="primary"
          onClick={() => {
            location.reload();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-10">
      <GuideOrb state="thinking" />
      <p className="s-muted">Waking the studio</p>
    </div>
  );
}
