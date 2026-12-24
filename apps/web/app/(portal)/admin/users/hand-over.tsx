import { Button, Dialog, useToast } from '@studio/ui';
import { Copy, Printer } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { FullLogo } from '../../../../components/logo.tsx';
import { QrCode } from '../../../../components/qr-code.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import { makeLinks, type Cohort, type HandedLink } from '../../../../lib/people.ts';
import { CohortChoice } from './place-choice.tsx';

const HOURS: Record<HandedLink['kind'], string> = {
  invitation: 'It works once, for 48 hours.',
  password: 'It works once, for 30 minutes.',
};

/** What an administrator can paste into WhatsApp or any other message. */
const messageFor = ({ fullName, kind, link }: HandedLink) =>
  [
    `Hello ${fullName}!`,
    kind === 'invitation'
      ? 'Your RCIL Learning Studio account is ready. Open your own link and choose a password of at least 12 characters:'
      : 'Here is your link to choose a new password for the RCIL Learning Studio:',
    link,
    `${HOURS[kind]} Please do not pass it on.`,
  ].join('\n');

function LinkRow({ one }: { one: HandedLink }) {
  const toast = useToast();
  const copy = async (text: string, title: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ kind: 'success', title });
    } catch {
      // Some browsers refuse. The address can still be copied by hand.
      toast({ kind: 'problem', title: 'Copy this link yourself', detail: one.link });
    }
  };
  return (
    <li className="sheet">
      <FullLogo className="sheet__logo" />
      <QrCode text={one.link} label={`Code for ${one.fullName}`} />
      <div className="flex min-w-0 flex-[1_1_240px] flex-col items-start gap-2">
        <h3 className="s-h3">{one.fullName}</h3>
        <ol className="sheet__steps">
          <li>Point the camera of your phone at the code, and open the page.</li>
          <li>Choose a password of at least 12 characters.</li>
          <li>Press “Install the app”, so that you can write without internet.</li>
        </ol>
        <p className="s-small s-muted">
          {HOURS[one.kind]} It opens only your account, so do not pass it on.
        </p>
        <div className="no-print flex flex-wrap gap-2">
          <Button
            icon={<Copy size={18} strokeWidth={1.75} aria-hidden />}
            aria-label={`Copy a message for ${one.fullName}`}
            onClick={() => void copy(messageFor(one), 'Message copied')}
          >
            Copy a message
          </Button>
          <Button
            variant="ghost"
            aria-label={`Only the link, for ${one.fullName}`}
            onClick={() => void copy(one.link, 'Link copied')}
          >
            Only the link
          </Button>
        </div>
      </div>
    </li>
  );
}

/** For one person, or for everybody in a cohort who has not joined yet (FR-AUTH-002). */
export function HandOver({
  person,
  cohorts,
  onClose,
}: {
  person?: { id: string; fullName: string };
  cohorts: Cohort[];
  onClose: () => void;
}) {
  const [cohortId, setCohortId] = useState(cohorts[0]?.id);
  const [links, setLinks] = useState<HandedLink[]>();
  const [isMissing, setIsMissing] = useState(false);
  const { pending, error, run } = useAction(async () => {
    const who = person ? { userId: person.id } : cohortId && { cohortId };
    setIsMissing(!who);
    if (who) setLinks((await makeLinks(who)).links);
  });
  const hasLinks = links !== undefined && links.length > 0;
  return (
    <Dialog
      open
      onOpenChange={onClose}
      wide
      title={person ? `A link for ${person.fullName}` : 'Invitations to hand over'}
      description="Send it by WhatsApp, show the code, or print it. New links stop earlier ones, also those in emails."
      actions={
        <>
          {hasLinks ? (
            <Button
              variant="primary"
              icon={<Printer size={18} strokeWidth={1.75} aria-hidden />}
              onClick={() => {
                print();
              }}
            >
              Print
            </Button>
          ) : (
            <Button variant="primary" loading={pending} loadingLabel="Making..." onClick={run}>
              {person ? 'Make a new link' : 'Make the links'}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {!person && !hasLinks && (
        <CohortChoice
          cohorts={cohorts}
          value={cohortId}
          onChange={(id) => {
            setCohortId(id);
            setLinks(undefined);
          }}
        />
      )}
      {hasLinks && (
        <>
          <p className="no-print font-bold">
            Close this only when you are done. The links are not shown again.
          </p>
          <ul aria-label="Links" className="sheets">
            {links.map((one) => (
              <LinkRow key={one.userId} one={one} />
            ))}
          </ul>
        </>
      )}
      <p role="status">{links?.length === 0 && 'Everybody in this cohort has already joined.'}</p>
      <FormError>{isMissing ? 'Choose a cohort first.' : error?.summary}</FormError>
    </Dialog>
  );
}
