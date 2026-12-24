'use client';

import { MFA_REQUIRED_ROLES } from '@studio/shared';
import { Badge, Button, DataTable, Input, type Column } from '@studio/ui';
import { QrCode, Upload } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import { Avatar } from '../../../../components/avatar.tsx';
import { FormError } from '../../../../components/form-parts.tsx';
import { Waking } from '../../../../components/waking.tsx';
import { useLoaded, useWatched } from '../../../../lib/hooks.ts';
import {
  getCohorts,
  getPeople,
  PAGE_SIZE,
  ROLE_NAMES,
  type Member,
} from '../../../../lib/people.ts';
import { CohortList } from './cohort-list.tsx';
import { InviteOne } from './invite-one.tsx';

const ListDialog = dynamic(async () => (await import('./list-dialog.tsx')).ListDialog);
const HandOver = dynamic(async () => (await import('./hand-over.tsx')).HandOver);
const PersonDialog = dynamic(async () => (await import('./person-dialog.tsx')).PersonDialog);

const never = () => false;

function twoStepOf({ mfaEnabled, roles, status }: Member) {
  if (mfaEnabled) return 'On';
  if (!roles.some((role) => MFA_REQUIRED_ROLES.some((needed) => needed === role))) {
    return 'Off, optional';
  }
  // Nobody can sign in without it, so this is only waiting for them.
  return status === 'invited' ? 'At first sign-in' : <strong>Not set up</strong>;
}

const STATUS_NAMES = {
  invited: 'Invited',
  active: undefined,
  locked: 'Locked for now',
  deactivated: 'Turned off',
};

const columnsFor = (onManage: (person: Member) => void): Column<Member>[] => [
  {
    key: 'person',
    header: 'Person',
    width: '34%',
    render: ({ fullName, email, status }) => (
      <span className="flex items-center gap-3">
        <Avatar name={fullName} />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            {fullName}
            {STATUS_NAMES[status] && <Badge>{STATUS_NAMES[status]}</Badge>}
          </span>
          <span className="s-small s-muted block font-normal break-all">{email}</span>
        </span>
      </span>
    ),
  },
  {
    key: 'role',
    header: 'Role',
    width: '18%',
    render: ({ roles }) => roles.map((role) => ROLE_NAMES[role]).join(', '),
  },
  {
    key: 'cohort',
    header: 'Cohort',
    width: '20%',
    render: ({ cohorts }) => cohorts.map(({ name }) => name).join(', ') || 'None',
  },
  { key: 'mfa', header: 'Two-step sign-in', width: '14%', render: twoStepOf },
  {
    key: 'manage',
    header: 'Manage',
    hideHeader: true,
    render: (person) => (
      <Button
        aria-label={`Manage ${person.fullName}`}
        onClick={() => {
          onManage(person);
        }}
      >
        Manage
      </Button>
    ),
  },
];

/** Accounts and cohorts, for administrators (FR-ADM-003). */
export function People() {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [round, setRound] = useState(0);
  const load = useCallback(
    async (text: string) => ({ round, page: await getPeople(text, limit) }),
    [limit, round],
  );
  const { data: answer, error } = useLoaded(load, search.trim());
  // After a change, nobody opens and saves what somebody was before it.
  const data = answer?.round === round ? answer.page : undefined;
  const cohorts = useWatched(getCohorts, never);
  const [isListOpen, setIsListOpen] = useState(false);
  const [managed, setManaged] = useState<Member>();
  const [handed, setHanded] = useState<Member | 'cohort'>();
  if (!cohorts.data) return <Waking error={cohorts.error} />;

  const reload = () => {
    setRound((before) => before + 1);
    cohorts.reload();
  };

  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <h1 className="text-2xl leading-8 font-extrabold">People</h1>
      <section className="s-card s-card--flat flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-4">
          <h2 className="s-h3 flex-[1_1_220px]">Everyone with an account</h2>
          <div className="flex-[1_1_240px]">
            <Input
              label="Find by name or email"
              type="search"
              value={search}
              maxLength={100}
              onChange={({ target }) => {
                setSearch(target.value);
                setLimit(PAGE_SIZE);
              }}
            />
          </div>
          <Button
            icon={<Upload size={18} strokeWidth={1.75} aria-hidden />}
            onClick={() => {
              setIsListOpen(true);
            }}
          >
            Invite from a CSV
          </Button>
          <Button
            icon={<QrCode size={18} strokeWidth={1.75} aria-hidden />}
            onClick={() => {
              setHanded('cohort');
            }}
          >
            Hand over invitations
          </Button>
        </div>
        <FormError>{error?.message}</FormError>
        <DataTable
          label="Everyone with an account"
          columns={columnsFor(setManaged)}
          rows={data?.users ?? []}
          rowKey={({ id }) => id}
          loading={!data && !error}
          minWidth={820}
          empty={!error && <p className="s-muted">Nobody has that name or address.</p>}
        />
        {data?.nextCursor && limit < 100 && (
          <div className="pt-1">
            <Button
              variant="ghost"
              onClick={() => {
                setLimit(100);
              }}
            >
              Show more people
            </Button>
          </div>
        )}
        {data?.nextCursor && limit >= 100 && (
          <p className="s-small s-muted">These are the first 100. Search to find somebody else.</p>
        )}
      </section>
      <InviteOne cohorts={cohorts.data.cohorts} onInvited={reload} />
      <CohortList {...cohorts.data} onChanged={reload} />
      {isListOpen && (
        <ListDialog
          cohorts={cohorts.data.cohorts}
          onInvited={() => {
            setIsListOpen(false);
            reload();
          }}
          onClose={() => {
            setIsListOpen(false);
          }}
        />
      )}
      {managed && (
        <PersonDialog
          person={managed}
          cohorts={cohorts.data.cohorts}
          onChanged={() => {
            setManaged(undefined);
            reload();
          }}
          onHandOver={() => {
            setHanded(managed);
            setManaged(undefined);
          }}
          onClose={() => {
            setManaged(undefined);
          }}
        />
      )}
      {handed && (
        <HandOver
          cohorts={cohorts.data.cohorts}
          {...(handed !== 'cohort' && { person: handed })}
          onClose={() => {
            setHanded(undefined);
          }}
        />
      )}
    </div>
  );
}
