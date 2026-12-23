'use client';

import { GlassCard, Loading, Skeleton, Switch, useToast } from '@studio/ui';
import { useState } from 'react';
import { ApiError } from '../../lib/api.ts';
import { useLoaded } from '../../lib/hooks.ts';
import {
  changeNotificationPrefs,
  getNotificationPrefs,
  type NotificationPrefs,
} from '../../lib/notifications.ts';
import { FormError } from '../form-parts.tsx';

interface Choice {
  name: keyof NotificationPrefs;
  label: string;
  hint: string;
}

const STUDENT: Choice[] = [
  {
    name: 'feedbackEmail',
    label: 'Feedback on my work, by email',
    hint: 'Decisions and messages. You always find them in the studio.',
  },
];
const STAFF: Choice[] = [
  {
    name: 'reviewsEmail',
    label: 'Reviews for me, by email',
    hint: 'When one is given to you, and when a student has waited almost a day.',
  },
  {
    name: 'summaryEmail',
    label: 'A summary every morning, by email',
    hint: 'What waits for you, on days when something does.',
  },
  {
    name: 'feedbackEmail',
    label: 'Replies from students, by email',
    hint: 'You always find them in the studio.',
  },
];

/** Emails about the account itself are always sent (FR-NTF-002). */
export function EmailChoices({ isStaff }: { isStaff: boolean }) {
  const toast = useToast();
  const { data, error } = useLoaded(getNotificationPrefs, '');
  const [changes, setChanges] = useState<Partial<NotificationPrefs>>({});
  const prefs = data && { ...data, ...changes };
  const change = (part: Partial<NotificationPrefs>) => {
    const before = changes;
    setChanges({ ...changes, ...part });
    changeNotificationPrefs(part).catch((problem: unknown) => {
      setChanges(before);
      toast({
        kind: 'problem',
        title: 'That was not saved',
        detail: problem instanceof ApiError ? problem.message : new ApiError().message,
      });
    });
  };
  return (
    <GlassCard as="section" aria-labelledby="notifications" className="p-5 sm:p-7">
      <h2 id="notifications" className="s-h2 pb-3">
        Notifications
      </h2>
      <FormError>{error?.message}</FormError>
      {!prefs && !error && (
        <Loading label="Loading your choices">
          <Skeleton shape="block" height={72} />
        </Loading>
      )}
      {prefs &&
        (isStaff ? STAFF : STUDENT).map(({ name, label, hint }) => (
          <div key={name} className="border-line border-t py-2">
            <Switch
              label={label}
              hint={hint}
              checked={prefs[name]}
              onCheckedChange={(isOn) => {
                change({ [name]: isOn });
              }}
            />
          </div>
        ))}
    </GlassCard>
  );
}
