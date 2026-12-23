'use client';

import { Button } from '@studio/ui';
import { Printer } from 'lucide-react';

export function PrintButton() {
  return (
    <Button
      variant="ghost"
      icon={<Printer size={20} strokeWidth={1.75} aria-hidden />}
      onClick={() => {
        print();
      }}
    >
      Print
    </Button>
  );
}
