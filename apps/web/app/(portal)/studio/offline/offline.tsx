'use client';

import { Button } from '@studio/ui';
import { usePathname } from 'next/navigation';
import { useLoaded } from '../../../../lib/hooks.ts';
import { isWorkbook } from '../../../../lib/portals.ts';
import { getKeptWorkbooks } from '../../../../lib/workbook.ts';
import { WorkbookList } from '../workbook/workbooks.tsx';
import { Workbook } from '../workbook/[id]/workbook.tsx';

export function Offline() {
  const path = usePathname();
  return isWorkbook(path) ? <Workbook id={path.split('/').at(-1) ?? ''} /> : <OnThisDevice />;
}

function OnThisDevice() {
  const { data: workbooks } = useLoaded(getKeptWorkbooks, '');
  if (!workbooks) return null;
  return (
    <div className="flex max-w-[880px] flex-col items-start gap-6 px-5 py-8 md:px-8">
      <h1 className="s-display">You are offline</h1>
      <p>
        {workbooks.length > 0
          ? 'Keep writing. Everything is safe on this device, and goes online when you are back.'
          : 'A workbook that you have opened on this device will be here, ready to write in.'}
      </p>
      <WorkbookList workbooks={workbooks} />
      <Button
        onClick={() => {
          location.reload();
        }}
      >
        Try again
      </Button>
    </div>
  );
}
