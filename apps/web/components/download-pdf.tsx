'use client';

import { Button } from '@studio/ui';
import { Download } from 'lucide-react';
import { useAction } from '../lib/hooks.ts';
import { downloadPdf } from '../lib/publishing.ts';
import { FormError } from './form-parts.tsx';

export function DownloadPdf({ at, isMain = false }: { at: string; isMain?: boolean }) {
  const { pending, error, run } = useAction(() => downloadPdf(at));
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant={isMain ? 'primary' : 'secondary'}
        fullWidth={isMain}
        loading={pending}
        icon={<Download size={20} strokeWidth={1.75} aria-hidden />}
        onClick={run}
      >
        Download the PDF
      </Button>
      <FormError>{error?.message}</FormError>
    </div>
  );
}
