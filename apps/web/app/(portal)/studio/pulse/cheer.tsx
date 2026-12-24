'use client';

import { Button, IconButton, useToast } from '@studio/ui';
import { Heart } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../../../../lib/api.ts';
import { countOf } from '../../../../lib/courses.ts';
import { cheer, type Win } from '../../../../lib/pulse.ts';

/** On your own news: how many cheered. On that of others: a button. */
export function Cheer({ win, isSmall = false }: { win: Win; isSmall?: boolean }) {
  const [isCheered, setIsCheered] = useState(win.isCheered);
  const toast = useToast();
  if (win.isMine) {
    const cheers = win.cheers ?? 0;
    return cheers > 0 ? (
      <span className="flex items-center gap-2 font-bold">
        <Heart size={20} strokeWidth={1.75} fill="currentColor" aria-hidden />
        {countOf(cheers, 'cheer')}
      </span>
    ) : null;
  }
  const change = () => {
    setIsCheered(!isCheered);
    cheer(win, !isCheered).catch((problem: unknown) => {
      setIsCheered(isCheered);
      toast({
        kind: 'problem',
        title: 'That did not reach them',
        detail: problem instanceof ApiError ? problem.message : new ApiError().message,
      });
    });
  };
  const icon = (
    <Heart
      size={isSmall ? 20 : 24}
      strokeWidth={1.75}
      fill={isCheered ? 'currentColor' : 'none'}
      aria-hidden
    />
  );
  return isSmall ? (
    <IconButton
      label={`Cheer ${win.firstName} on: ${win.outcome}`}
      aria-pressed={isCheered}
      onClick={change}
    >
      {icon}
    </IconButton>
  ) : (
    <Button
      variant={isCheered ? 'secondary' : 'primary'}
      icon={icon}
      aria-pressed={isCheered}
      onClick={change}
    >
      Cheer {win.firstName} on
    </Button>
  );
}
