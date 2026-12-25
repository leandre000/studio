'use client';

import type { StudioSettings } from '@studio/shared';
import { Badge, Button, Input, Switch, useToast } from '@studio/ui';
import { Lock } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState, type ReactNode } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import { Storage } from './storage.tsx';
import { getSettings, saveSettings, type SettingsAnswer } from '../../../../lib/settings.ts';

const EmailDialog = dynamic(async () => (await import('./email-dialog.tsx')).EmailDialog);

/** Every number on the page, by the place it has in the settings. */
const numbersOf = ({ review, health, files }: StudioSettings) => ({
  'review.targetHours': review.targetHours,
  'review.warnPercent': review.warnPercent,
  'health.quietDays.talk': health.quietDays.talk,
  'health.quietDays.atRisk': health.quietDays.atRisk,
  'health.lateDays.talk': health.lateDays.talk,
  'health.lateDays.atRisk': health.lateDays.atRisk,
  'health.oldRequestDays': health.oldRequestDays,
  'health.oldRequests.talk': health.oldRequests.talk,
  'health.oldRequests.atRisk': health.oldRequests.atRisk,
  'files.evidenceMb': files.evidenceMb,
  'files.resourceMb': files.resourceMb,
  'files.studentMb': files.studentMb,
  'files.studioMb': files.studioMb,
});
type Place = keyof ReturnType<typeof numbersOf>;
type Typed = Record<Place, string>;

const typedFrom = (settings: StudioSettings) =>
  Object.fromEntries(
    Object.entries(numbersOf(settings)).map(([place, number]) => [place, String(number)]),
  ) as Typed;

/** What is empty or not a number is refused by the API, which says so at the field. */
function settingsFrom(typed: Typed, pauseWeekends: boolean, { emails }: StudioSettings) {
  const at = (place: Place) => (typed[place].trim() === '' ? Number.NaN : Number(typed[place]));
  const steps = (place: 'quietDays' | 'lateDays' | 'oldRequests') => ({
    talk: at(`health.${place}.talk`),
    atRisk: at(`health.${place}.atRisk`),
  });
  return {
    review: {
      targetHours: at('review.targetHours'),
      warnPercent: at('review.warnPercent'),
      pauseWeekends,
    },
    health: {
      quietDays: steps('quietDays'),
      lateDays: steps('lateDays'),
      oldRequestDays: at('health.oldRequestDays'),
      oldRequests: steps('oldRequests'),
    },
    files: {
      evidenceMb: at('files.evidenceMb'),
      resourceMb: at('files.resourceMb'),
      studentMb: at('files.studentMb'),
      studioMb: at('files.studioMb'),
    },
    emails,
  } satisfies StudioSettings;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="s-card s-card--flat flex flex-col gap-5">
      <h2 className="s-h3">{title}</h2>
      {children}
    </section>
  );
}

function SettingsForm({ settings: loaded, usualEmails }: SettingsAnswer) {
  const toast = useToast();
  const [saved, setSaved] = useState(loaded);
  const [typed, setTyped] = useState(() => typedFrom(loaded));
  const [pauses, setPauses] = useState(loaded.review.pauseWeekends);
  const [isWriting, setIsWriting] = useState(false);
  const { pending, error, run } = useAction(async () => {
    const settings = settingsFrom(typed, pauses, saved);
    await saveSettings(settings);
    setSaved(settings);
    toast({ kind: 'success', title: 'Settings saved' });
  });
  const field = (place: Place, label: string) => (
    <Input
      label={label}
      inputMode="numeric"
      maxLength={7}
      value={typed[place]}
      error={error?.field(place)}
      onChange={({ target }) => {
        setTyped({ ...typed, [place]: target.value });
      }}
    />
  );
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header>
        <h1 className="text-2xl leading-8 font-extrabold">Studio settings</h1>
        <p className="s-muted">They count for everybody, from the moment you save them.</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title="Reviews">
          {field('review.targetHours', 'First answer within, in hours')}
          {field('review.warnPercent', 'Warn staff after this much of that time, in percent')}
          <Switch
            label="Leave weekends out"
            hint="Saturday and Sunday in Rwanda do not count. Reports say so."
            checked={pauses}
            onCheckedChange={setPauses}
          />
        </Card>
        <Card title="When a student may need help">
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="s-muted pb-2">Days without writing or evidence</legend>
            {field('health.quietDays.talk', 'Needs Conversation after')}
            {field('health.quietDays.atRisk', 'At Risk after')}
          </fieldset>
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="s-muted pb-2">Days since a deadline with work still to send</legend>
            {field('health.lateDays.talk', 'Needs Conversation after')}
            {field('health.lateDays.atRisk', 'At Risk after')}
          </fieldset>
          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="s-muted pb-2">Open requests for a change</legend>
            <div className="sm:col-span-2">
              {field('health.oldRequestDays', 'Count them once they are this many days old')}
            </div>
            {field('health.oldRequests.talk', 'Needs Conversation from')}
            {field('health.oldRequests.atRisk', 'At Risk from')}
          </fieldset>
        </Card>
        <Card title="Files">
          {field('files.evidenceMb', 'Largest student file, in MB (up to 25)')}
          {field('files.resourceMb', 'Largest teaching file, in MB (up to 50)')}
          {field('files.studentMb', 'All files of one student, in MB')}
          {field('files.studioMb', 'All files of everybody, in MB (the free plan holds 5000)')}
        </Card>
        <Card title="Storage">
          <Storage studioMb={saved.files.studioMb} />
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="AI features">
            <p className="flex flex-wrap items-center gap-3">
              <Badge icon={<Lock size={16} strokeWidth={1.75} aria-hidden />}>Off</Badge>
              No AI service is connected.
            </p>
            <p className="s-muted">
              Turning one on needs an approved change request and a privacy review.
            </p>
          </Card>
          <Card title="Emails">
            <p>Invitation, new password, feedback, a change, and verified.</p>
            <div>
              <Button
                onClick={() => {
                  setIsWriting(true);
                }}
              >
                Edit email wording
              </Button>
            </div>
          </Card>
        </div>
      </div>
      <FormError>{error?.summary}</FormError>
      <div>
        <Button variant="primary" loading={pending} onClick={run}>
          Save settings
        </Button>
      </div>
      {isWriting && (
        <EmailDialog
          saved={saved}
          usual={usualEmails}
          onSaved={(settings) => {
            setSaved(settings);
            setIsWriting(false);
            toast({ kind: 'success', title: 'Email saved' });
          }}
          onClose={() => {
            setIsWriting(false);
          }}
        />
      )}
    </div>
  );
}

export function StudioSettingsPage() {
  const { data, error } = useLoaded(getSettings, '');
  return data ? <SettingsForm {...data} /> : <Waking error={error} />;
}
