import type { LiveMode } from '@studio/shared';
import { Button, Checkbox, Dialog, Input, Select } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import {
  changeSession,
  fromField,
  getLiveChoices,
  MODE_NAMES,
  planSession,
  STAFF_ONLY,
  toField,
  type LiveConsole,
} from '../../../../lib/live.ts';
import { aboutFile, getResources } from '../../../../lib/resources.ts';

const HOUR_MS = 3_600_000;
const STAFF = 'staff';
const nextHour = () => new Date(Math.ceil(Date.now() / HOUR_MS) * HOUR_MS);

const loadChoices = async () => {
  const [{ cohorts, staffFiles }, { resources }] = await Promise.all([
    getLiveChoices(),
    getResources(),
  ]);
  return { cohorts, staffFiles, files: resources.filter(({ state }) => state === 'ready') };
};

/** Plans a session, or changes one that is not over. */
export function PlanDialog({
  existing,
  onSaved,
  onClose,
}: {
  existing?: Pick<LiveConsole, 'session' | 'files'>;
  onSaved: (id: string) => void;
  onClose: () => void;
}) {
  const { data, error: loadError } = useLoaded(loadChoices, '');
  const session = existing?.session;
  const [title, setTitle] = useState(session?.title ?? '');
  const [chosenCohort, setCohort] = useState<string>();
  const [moduleId, setModule] = useState('');
  const [startsAt, setStartsAt] = useState(() =>
    toField(session ? new Date(session.startsAt) : nextHour()),
  );
  const [mode, setMode] = useState<LiveMode>('learning');
  const [files, setFiles] = useState(() => new Set(existing?.files.map(({ id }) => id)));

  // Most people have one cohort, and then there is nothing to choose.
  const [only, ...others] = data?.cohorts ?? [];
  const audience = chosenCohort ?? (only && others.length === 0 ? only.id : '');
  const cohort = data?.cohorts.find(({ id }) => id === audience);
  const isForStaff = session ? session.classOf === null : audience === STAFF;
  const courseCode =
    session?.classOf?.courseCode ?? cohort?.modules.find(({ id }) => id === moduleId)?.courseCode;
  const possibleFiles = isForStaff
    ? (data?.staffFiles ?? []).map(({ id, title: name, track }) => ({ id, name, about: track }))
    : (data?.files ?? [])
        .filter((file) => file.courseCode === courseCode)
        .map((file) => ({ id: file.id, name: file.title, about: aboutFile(file) }));
  const canMove = !session || session.status === 'scheduled';

  const { pending, error, run } = useAction(async () => {
    const resourceIds = [...files];
    if (session) {
      await changeSession(session.id, {
        title,
        resourceIds,
        ...(canMove && startsAt && { startsAt: fromField(startsAt) }),
      });
      onSaved(session.id);
      return;
    }
    const { id } = await planSession({
      title,
      for: isForStaff ? null : { cohortId: cohort?.id ?? '', moduleId },
      startsAt: startsAt ? fromField(startsAt) : '',
      mode,
      resourceIds,
    });
    onSaved(id);
  });

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={session ? 'Change this session' : 'Schedule a session'}
      description={
        session
          ? session.classOf
            ? `${session.classOf.cohortName}, ${session.classOf.moduleTitle}`
            : STAFF_ONLY
          : isForStaff
            ? 'All staff see it, and can join once you start it. No student does.'
            : 'The students of the cohort see it, and can join once you start it.'
      }
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            {session ? 'Save the changes' : 'Schedule it'}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <Input
        label="Title"
        value={title}
        maxLength={200}
        required
        error={error?.field('title')}
        onChange={({ target }) => {
          setTitle(target.value);
        }}
      />
      {!session && (
        <>
          <Select
            label="Who it is for"
            value={audience}
            error={error?.field('for.cohortId')}
            {...(data?.cohorts.length === 0 && {
              hint: 'None of your cohorts has students yet',
            })}
            options={[
              ...(data?.cohorts ?? []).map(({ id, name }) => ({ value: id, label: name })),
              { value: STAFF, label: STAFF_ONLY },
            ]}
            onValueChange={(id) => {
              setCohort(id);
              setModule('');
              setFiles(new Set());
            }}
          />
          {!isForStaff && (
            <Select
              label="Module"
              value={moduleId}
              error={error?.field('for.moduleId')}
              {...(!cohort && { disabledReason: 'Choose a cohort first' })}
              options={(cohort?.modules ?? []).map((module) => ({
                value: module.id,
                label: `${module.courseCode}, ${module.position}. ${module.title}`,
              }))}
              onValueChange={(id) => {
                setModule(id);
                setFiles(new Set());
              }}
            />
          )}
          <Select
            label="Opens as"
            hint={`Learning: ${isForStaff ? 'everybody works on an exercise' : 'everybody writes'}. Presentation: everybody follows your slides. You can switch at any time.`}
            value={mode}
            options={Object.entries(MODE_NAMES).map(([value, label]) => ({ value, label }))}
            onValueChange={(value) => {
              setMode(value === 'presentation' ? 'presentation' : 'learning');
            }}
          />
        </>
      )}
      {canMove && (
        <Input
          label="Starts"
          type="datetime-local"
          hint="The time in Rwanda"
          value={startsAt}
          error={error?.field('startsAt') && 'Choose a day and a time'}
          onChange={({ target }) => {
            setStartsAt(target.value);
          }}
        />
      )}
      {(courseCode ?? isForStaff) && (
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-1 font-bold">Files for this session</legend>
          {data && possibleFiles.length === 0 && (
            <p className="s-hint">
              {isForStaff
                ? 'The lessons for staff have no files yet.'
                : 'This course has no teaching files yet.'}
            </p>
          )}
          {possibleFiles.map((file) => (
            <Checkbox
              key={file.id}
              label={file.name}
              hint={file.about}
              checked={files.has(file.id)}
              onCheckedChange={(isChosen) => {
                const next = new Set(files);
                if (isChosen) next.add(file.id);
                else next.delete(file.id);
                setFiles(next);
              }}
            />
          ))}
        </fieldset>
      )}
      <FormError>{error?.summary ?? loadError?.message}</FormError>
    </Dialog>
  );
}
