import type { CourseCode } from '@studio/shared';
import { Button, Checkbox, Dialog, useToast } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { callApi } from '../../../../lib/api.ts';
import { countOf } from '../../../../lib/courses.ts';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import { getStudentAccounts, type Cohort } from '../../../../lib/people.ts';
import { CourseChoice, useCourses } from './place-choice.tsx';

/** Puts a whole class on its courses at once, also people who were invited before there were any. */
export function StudentsDialog({
  cohort,
  onSaved,
  onClose,
}: {
  cohort: Cohort;
  onSaved: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const { all, open } = useCourses();
  const known = { all: all?.filter(({ code }) => open?.includes(code)), open };
  const { data: everybody, error: loadError } = useLoaded(getStudentAccounts, '');
  // Whoever is in another cohort moves with "Manage" on their own line, so never by accident.
  const students = everybody?.filter(
    ({ courses }) => courses.length === 0 || courses.some(({ cohortId }) => cohortId === cohort.id),
  );
  const [picked, setPicked] = useState<CourseCode[]>();
  // With one course there is nothing to choose.
  const courses = picked ?? (open?.length === 1 ? open : []);
  const [ticked, setTicked] = useState<string[]>();
  // The class itself, until somebody chooses. People without a cohort may be meant for another.
  const chosen =
    ticked ?? students?.filter((student) => student.courses.length > 0).map(({ id }) => id) ?? [];
  const isEverybody = chosen.length === students?.length;
  const { pending, error, run } = useAction(async () => {
    await callApi('POST', `/cohorts/${cohort.id}/students`, {
      courses,
      students: chosen,
    });
    toast({ kind: 'success', title: `${countOf(chosen.length, 'student')} added` });
    onSaved();
  });

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={`Students of ${cohort.name}`}
      description="Everybody you tick follows these courses in this cohort. Courses they already follow stay."
      actions={
        <>
          <Button variant="primary" loading={pending} loadingLabel="Saving..." onClick={run}>
            Add to these courses
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <CourseChoice courses={known} value={courses} onChange={setPicked} />
      <fieldset className="flex flex-col">
        <legend className="font-semibold">Students</legend>
        {students?.length === 0 && (
          <p className="s-muted">Nobody is free to join. Invite students first.</p>
        )}
        {students && students.length > 1 && (
          <div>
            <Button
              variant="ghost"
              onClick={() => {
                setTicked(isEverybody ? [] : students.map(({ id }) => id));
              }}
            >
              {isEverybody ? 'Untick everybody' : 'Tick everybody'}
            </Button>
          </div>
        )}
        {students?.map(({ id, fullName, email, courses: theirs }) => (
          <Checkbox
            key={id}
            label={fullName}
            hint={theirs.length > 0 ? theirs.map(({ code }) => code).join(', ') : email}
            checked={chosen.includes(id)}
            onCheckedChange={(checked) => {
              setTicked(checked ? [...chosen, id] : chosen.filter((other) => other !== id));
            }}
          />
        ))}
      </fieldset>
      <FormError>
        {loadError?.message ??
          error?.field('courses') ??
          error?.field('students') ??
          error?.summary}
      </FormError>
    </Dialog>
  );
}
