import { ROLES, type CourseCode, type Role } from '@studio/shared';
import { Button, Checkbox, Dialog, Input, useToast } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { usePortalSession } from '../../../../components/portal-session.tsx';
import { callApi } from '../../../../lib/api.ts';
import { useAction } from '../../../../lib/hooks.ts';
import { ROLE_NAMES, type Cohort, type Member } from '../../../../lib/people.ts';
import { PersonData } from './person-data.tsx';
import { CohortChoice, CourseChoice, useCourses } from './place-choice.tsx';

const sameList = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((item) => other.includes(item));

/** Things that happen at once, apart from what the form saves. */
function AccountActions({
  person,
  onChanged,
  onHandOver,
}: {
  person: Member;
  onChanged: (title: string) => void;
  onHandOver: () => void;
}) {
  const isOff = person.status === 'deactivated';
  const resend = useAction(async () => {
    await callApi('POST', `/users/${person.id}/invitations`);
    onChanged('Invited again');
  });
  const reset = useAction(async () => {
    await callApi('DELETE', `/users/${person.id}/mfa`);
    onChanged('Two-step sign-in was reset');
  });
  const turn = useAction(async () => {
    await callApi('PATCH', `/users/${person.id}`, { active: isOff });
    onChanged(isOff ? 'The account works again' : 'The account is turned off');
  });
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">The account</h3>
      <div className="flex flex-wrap gap-2">
        {person.status === 'invited' && (
          <Button loading={resend.pending} onClick={resend.run}>
            Send the invitation again
          </Button>
        )}
        {(person.status === 'invited' || person.status === 'active') && (
          <Button onClick={onHandOver}>
            {person.status === 'invited' ? 'Hand over a link' : 'Link for a new password'}
          </Button>
        )}
        {person.mfaEnabled && (
          <Button loading={reset.pending} onClick={reset.run}>
            Reset two-step sign-in
          </Button>
        )}
        <Button variant={isOff ? 'secondary' : 'danger'} loading={turn.pending} onClick={turn.run}>
          {isOff ? 'Turn the account on' : 'Turn the account off'}
        </Button>
      </div>
      <FormError>{(resend.error ?? reset.error ?? turn.error)?.message}</FormError>
    </div>
  );
}

export function PersonDialog({
  person,
  cohorts,
  onChanged,
  onHandOver,
  onClose,
}: {
  person: Member;
  cohorts: Cohort[];
  onChanged: () => void;
  onHandOver: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const isMe = usePortalSession().session.user.id === person.id;
  const [fullName, setFullName] = useState(person.fullName);
  const [email, setEmail] = useState(person.email);
  const [roles, setRoles] = useState<Role[]>(person.roles);
  const joined = person.courses.map(({ code }) => code);
  const [cohortId, setCohortId] = useState(person.courses[0]?.cohortId);
  const [courses, setCourses] = useState<CourseCode[]>(joined);
  const known = useCourses();
  const isStudent = roles.includes('student');
  const done = (title: string) => {
    toast({ kind: 'success', title });
    onChanged();
  };

  const { pending, error, run } = useAction(async () => {
    const changes = {
      ...(fullName !== person.fullName && { fullName }),
      ...(email !== person.email && { email }),
      ...(!sameList(roles, person.roles) && { roles }),
    };
    if (Object.keys(changes).length > 0) await callApi('PATCH', `/users/${person.id}`, changes);
    const hasMoved =
      !sameList(courses, joined) ||
      cohortId !== person.courses[0]?.cohortId ||
      person.courses.some((place) => place.cohortId !== cohortId);
    if (isStudent && cohortId && hasMoved) {
      await callApi('PUT', `/cohorts/${cohortId}/students/${person.id}`, { courses });
    }
    done(email === person.email ? 'Saved' : 'Saved. The new address has to be confirmed first');
  });

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={person.fullName}
      description="Changing a role signs them out everywhere, so that it counts at once."
      actions={
        <>
          <Button variant="primary" loading={pending} loadingLabel="Saving..." onClick={run}>
            Save changes
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <Input
        label="Full name"
        value={fullName}
        maxLength={200}
        error={error?.field('fullName')}
        onChange={({ target }) => {
          setFullName(target.value);
        }}
      />
      <Input
        label="Email"
        type="email"
        value={email}
        maxLength={254}
        error={error?.field('email')}
        {...(person.status !== 'active' && {
          disabledReason: 'This can change once the account is active',
        })}
        onChange={({ target }) => {
          setEmail(target.value);
        }}
      />
      <fieldset className="flex flex-col">
        <legend className="font-semibold">Roles</legend>
        {ROLES.map((role) => (
          <Checkbox
            key={role}
            label={ROLE_NAMES[role]}
            checked={roles.includes(role)}
            disabledReason={isMe ? 'Ask another administrator to change yours' : undefined}
            onCheckedChange={(checked) => {
              setRoles(checked ? [...roles, role] : roles.filter((other) => other !== role));
            }}
          />
        ))}
      </fieldset>
      {isStudent && (
        <>
          <CohortChoice cohorts={cohorts} value={cohortId} onChange={setCohortId} />
          {cohortId && (
            <CourseChoice courses={known} value={courses} kept={joined} onChange={setCourses} />
          )}
        </>
      )}
      <FormError>{error?.field('roles') ?? error?.field('courses') ?? error?.summary}</FormError>
      {!isMe && (
        <>
          <AccountActions person={person} onChanged={done} onHandOver={onHandOver} />
          <PersonData
            person={person}
            onErased={() => {
              done('The person and their work are erased');
            }}
          />
        </>
      )}
    </Dialog>
  );
}
