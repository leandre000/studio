import { Button, Dialog, useToast } from '@studio/ui';
import { useRef, useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { callApi } from '../../../../lib/api.ts';
import { countOf } from '../../../../lib/courses.ts';
import { useAction } from '../../../../lib/hooks.ts';
import type { Cohort } from '../../../../lib/people.ts';
import { CohortChoice } from './place-choice.tsx';

const EXAMPLE = `name,email,role,courses
Grace Ingabire,grace@example.org,student,RES 101
Jean Habimana,jean@example.org,reviewer,`;

export function ListDialog({
  cohorts,
  onInvited,
  onClose,
}: {
  cohorts: Cohort[];
  onInvited: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [isMissing, setIsMissing] = useState(false);
  const [cohortId, setCohortId] = useState(cohorts[0]?.id);
  const { pending, error, run } = useAction(async () => {
    if (!file) {
      setIsMissing(true);
      return;
    }
    const { invited } = await callApi<{ invited: number }>('POST', '/users/bulk-invite', {
      csv: await file.text(),
      ...(cohortId && { cohortId }),
    });
    toast({ kind: 'success', title: `${countOf(invited, 'invitation')} on the way` });
    onInvited();
  });
  const problems = error?.problemsIn('csv') ?? [];

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Invite from a CSV"
      description="Save your spreadsheet as CSV, with these columns. Up to 200 people at once."
      actions={
        <>
          <Button variant="primary" loading={pending} loadingLabel="Sending..." onClick={run}>
            Send the invitations
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <pre className="s-small rounded-2xl bg-(--disc) p-4 break-words whitespace-pre-wrap">
        {EXAMPLE}
      </pre>
      <p className="s-small s-muted">
        The role is student, reviewer, course lead or funder. Administrators are invited one at a
        time.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => picker.current?.click()}>
          {file ? 'Choose another file' : 'Choose a file'}
        </Button>
        <span className="min-w-0 flex-1 break-words">{file?.name ?? 'No file yet'}</span>
        <input
          ref={picker}
          type="file"
          accept=".csv,text/csv"
          hidden
          aria-label="The list of people"
          onChange={({ target }) => {
            const [chosen] = target.files ?? [];
            target.value = '';
            if (!chosen) return;
            setFile(chosen);
            setIsMissing(false);
          }}
        />
      </div>
      <CohortChoice cohorts={cohorts} value={cohortId} onChange={setCohortId} />
      <div role="alert">
        {problems.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="font-bold">Nobody was invited yet. Please mend the file first.</p>
            <ul className="s-small list-disc pl-5">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <FormError>
        {isMissing ? 'Choose a file first.' : (error?.field('courses') ?? error?.summary)}
      </FormError>
    </Dialog>
  );
}
