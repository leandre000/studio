'use client';

import { AUDIT_GROUPS, type AuditGroup } from '@studio/shared';
import { Button, DataTable, Input, Select, useToast, type Column } from '@studio/ui';
import { Download, Lock } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import {
  asCsv,
  dayOf,
  exportAudit,
  getAuditPage,
  GROUP_NAMES,
  nameOf,
  shortId,
  timeOf,
  type AuditEntry,
  type AuditFilter,
} from '../../../../lib/audit.ts';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import { saveFile } from '../../../../lib/save-file.ts';

const ANY = 'any';
const GROUPS = Object.keys(AUDIT_GROUPS) as AuditGroup[];

function IdButton({
  type,
  id,
  onChoose,
}: {
  type: string | null;
  id: string | null;
  onChoose: (id: string) => void;
}) {
  if (!id) return <span className="s-muted">None</span>;
  return (
    <button
      type="button"
      className="text-link min-h-12 cursor-pointer font-mono"
      title={id}
      onClick={() => {
        onChoose(id);
      }}
    >
      {shortId(type, id)}
    </button>
  );
}

const columnsFor = (onChoose: (id: string) => void): Column<AuditEntry>[] => [
  {
    key: 'time',
    header: 'Time',
    width: '22%',
    render: (entry) => (
      <span className="flex flex-col">
        <span className="font-mono">{timeOf(entry)}</span>
        <span className="s-small s-muted font-normal">{dayOf(entry)}</span>
      </span>
    ),
  },
  { key: 'what', header: 'What happened', render: ({ action }) => nameOf(action) },
  {
    key: 'by',
    header: 'By',
    width: '18%',
    render: ({ actorId }) => <IdButton type="user" id={actorId} onChoose={onChoose} />,
  },
  {
    key: 'on',
    header: 'On',
    width: '22%',
    render: ({ targetType, targetId }) => (
      <IdButton type={targetType} id={targetId} onChoose={onChoose} />
    ),
  },
];

/** One part of the list. The next one is only asked for when somebody wants it. */
function Entries({
  query,
  before,
  onChoose,
}: {
  query: string;
  before?: string;
  onChoose: (id: string) => void;
}) {
  const { data, error } = useLoaded(getAuditPage, before ? `${query}&before=${before}` : query);
  const [showsMore, setShowsMore] = useState(false);
  return (
    <>
      <DataTable
        label={before ? 'Earlier entries' : 'Entries'}
        columns={columnsFor(onChoose)}
        rows={data?.entries ?? []}
        rowKey={({ id }) => id}
        loading={!data && !error}
        empty={!error && <p className="s-muted">Nothing like this is in the log.</p>}
      />
      <FormError>{error?.message}</FormError>
      {data?.next &&
        (showsMore ? (
          <Entries query={query} before={data.next} onChoose={onChoose} />
        ) : (
          <div>
            <Button
              variant="ghost"
              onClick={() => {
                setShowsMore(true);
              }}
            >
              Show earlier entries
            </Button>
          </div>
        ))}
    </>
  );
}

/** Who did what, and when (FR-ADM-005). */
export function AuditLog() {
  const toast = useToast();
  const [day, setDay] = useState('');
  const [group, setGroup] = useState<AuditGroup>();
  const [about, setAbout] = useState('');
  const id = about.trim().toLowerCase();
  const isIdOdd = id !== '' && !/^[0-9a-f-]{4,36}$/.test(id);
  const filter: AuditFilter = {
    ...(day && { day }),
    ...(group && { group }),
    ...(id && !isIdOdd && { about: id }),
  };
  const query = new URLSearchParams({ ...filter }).toString();
  const { pending, error, run } = useAction(async () => {
    const { entries, next } = await exportAudit(filter);
    saveFile(`audit-log${day && `-${day}`}.csv`, new Blob([asCsv(entries)], { type: 'text/csv' }));
    toast({
      kind: 'success',
      title: entries.length === 1 ? '1 entry saved' : `${entries.length} entries saved`,
      ...(next && { detail: 'There are more. Choose a day to get the rest.' }),
    });
  });
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <h1 className="text-2xl leading-8 font-extrabold">Audit log</h1>
      <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto]">
        <Input
          label="Day"
          type="date"
          value={day}
          onChange={({ target }) => {
            setDay(target.value);
          }}
        />
        <Select
          label="Action"
          value={group ?? ANY}
          options={[
            { value: ANY, label: 'All actions' },
            ...GROUPS.map((value) => ({ value, label: GROUP_NAMES[value] })),
          ]}
          onValueChange={(value) => {
            setGroup(GROUPS.find((known) => known === value));
          }}
        />
        <Input
          label="Person or item ID"
          value={about}
          maxLength={40}
          error={isIdOdd ? 'Give at least the last 4 characters' : undefined}
          onChange={({ target }) => {
            setAbout(target.value);
          }}
        />
        <div className="xl:pt-7">
          <Button
            variant="primary"
            loading={pending}
            icon={<Download size={20} strokeWidth={1.75} aria-hidden />}
            onClick={run}
          >
            Export this list
          </Button>
        </div>
      </div>
      <FormError>{error?.message}</FormError>
      <section aria-label="The log" className="s-card s-card--flat flex flex-col gap-4">
        <Entries key={query} query={query} onChoose={setAbout} />
      </section>
      <p className="s-muted flex items-start gap-3">
        <Lock size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />
        The log holds IDs, never names or emails. Nobody can edit it. Times are in Rwanda.
      </p>
    </div>
  );
}
