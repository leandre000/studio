import { Button, StatusBadge } from '@studio/ui';
import { useRouter } from 'next/navigation';
import { FormError, MainLink } from '../../../../components/form-parts.tsx';
import { countOf, dayInKigali } from '../../../../lib/courses.ts';
import { useAction } from '../../../../lib/hooks.ts';
import type { NextAction } from '../../../../lib/home.ts';
import { openWorkbook } from '../../../../lib/workbook.ts';

type Write = Extract<NextAction, { kind: 'write' }>;

function whyWrite({ wordsLeft, dueAt, started }: Write): string {
  const left = wordsLeft === null ? '' : `${countOf(wordsLeft, 'word')} to go`;
  const due = dueAt ? `due on ${dayInKigali(dueAt)}` : '';
  const facts = [left, due].filter(Boolean).join(', ');
  const start = started
    ? 'Your text is where you left it.'
    : 'One rough paragraph is a good start.';
  return facts ? `${facts}. ${start}` : start;
}

function WriteStep({ action }: { action: Write }) {
  const router = useRouter();
  const { pending, error, run } = useAction(async () => {
    const { id } = await openWorkbook(action.moduleId);
    router.push(`/studio/workbook/${id}`);
  });
  return (
    <>
      <Title>
        {action.started ? `Keep writing: ${action.title}` : `Start writing: ${action.title}`}
      </Title>
      <p>{whyWrite(action)}</p>
      <Button variant="primary" loading={pending} onClick={run}>
        Open my workbook
      </Button>
      <FormError>{error?.message}</FormError>
    </>
  );
}

function Title({ children }: { children: string }) {
  return <h2 className="text-2xl leading-8 font-bold">{children}</h2>;
}

/** The one thing to do now (FR-STU-002). The API picks it, by fixed rules. */
export function NextStep({ action }: { action: NextAction }) {
  switch (action.kind) {
    case 'write':
      return <WriteStep action={action} />;
    case 'revise':
      return (
        <>
          <StatusBadge status="revision_needed" />
          <Title>{`One change to make: ${action.title}`}</Title>
          <p>
            {action.outcomeCode
              ? `Then Outcome ${action.outcomeCode} can go back to your reviewer.`
              : 'Then it can go back to your reviewer.'}
          </p>
          <MainLink href="/studio/feedback">See what to change</MainLink>
        </>
      );
    case 'replace_file':
      return (
        <>
          <Title>{`A file needs another try: ${action.title}`}</Title>
          <p>It did not pass our check. The card on your board says why.</p>
          <MainLink href="/studio/evidence">Open my evidence</MainLink>
        </>
      );
    case 'add_evidence':
      return (
        <>
          <Title>{`Show your work: ${action.title}`}</Title>
          <p>Outcome {action.outcomeCode} has no evidence yet. A photo or a data file will do.</p>
          <MainLink href="/studio/evidence">Add evidence</MainLink>
        </>
      );
    case 'all_done':
      return (
        <>
          <Title>Everything is in place</Title>
          <p>
            You have written it and shown it. Verified work can become a paper with your name on.
          </p>
          <MainLink href="/studio/portfolio">Open my portfolio</MainLink>
        </>
      );
    case 'wait_for_course':
      return (
        <>
          <Title>Everything is in place</Title>
          <p>You have written it and shown it. Rest, or read through your work once more.</p>
        </>
      );
  }
}
