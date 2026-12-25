import { COHORT_STAFF_ROLES, ROLES, type CourseCode, type Role } from '@studio/shared';
import { Button, Input, Select, useToast } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { callApi } from '../../../../lib/api.ts';
import { useAction } from '../../../../lib/hooks.ts';
import { ROLE_NAMES, type Cohort } from '../../../../lib/people.ts';
import { CohortChoice, CourseChoice, useCourses } from './place-choice.tsx';

export function InviteOne({ cohorts, onInvited }: { cohorts: Cohort[]; onInvited: () => void }) {
  const toast = useToast();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('student');
  const [cohortId, setCohortId] = useState(cohorts[0]?.id);
  const known = useCourses();
  const [chosen, setChosen] = useState<CourseCode[]>();
  // Most students begin with the first one.
  const courses = chosen ?? known.open?.slice(0, 1) ?? [];
  const isStudent = role === 'student';
  const hasPlace = isStudent || COHORT_STAFF_ROLES.some((one) => one === role);
  const { pending, error, onSubmit } = useAction(async () => {
    await callApi('POST', '/users', {
      fullName,
      email,
      roles: [role],
      ...(hasPlace && cohortId && { cohortId, ...(isStudent && { courses }) }),
    });
    toast({ kind: 'success', title: 'Invited', detail: `${email} has 48 hours to accept.` });
    setFullName('');
    setEmail('');
    onInvited();
  });

  return (
    <section aria-labelledby="invite" className="s-card s-card--flat">
      <h2 id="invite" className="s-h3 pb-4">
        Invite one person
      </h2>
      <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Input
            label="Full name"
            required
            maxLength={200}
            value={fullName}
            error={error?.field('fullName')}
            onChange={({ target }) => {
              setFullName(target.value);
            }}
          />
          <Input
            label="Email"
            type="email"
            required
            maxLength={254}
            value={email}
            error={error?.field('email')}
            onChange={({ target }) => {
              setEmail(target.value);
            }}
          />
          <Select
            label="Role"
            value={role}
            options={ROLES.map((value) => ({ value, label: ROLE_NAMES[value] }))}
            onValueChange={(value) => {
              setRole(ROLES.find((one) => one === value) ?? 'student');
            }}
          />
          {hasPlace && <CohortChoice cohorts={cohorts} value={cohortId} onChange={setCohortId} />}
        </div>
        {isStudent && cohortId && (
          <CourseChoice courses={known} value={courses} onChange={setChosen} />
        )}
        <FormError>{error?.field('courses') ?? error?.summary}</FormError>
        <Button
          type="submit"
          variant="primary"
          loading={pending}
          loadingLabel="Sending..."
          className="self-start"
        >
          Send the invitation
        </Button>
      </form>
    </section>
  );
}
