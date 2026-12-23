'use client';

import { Button, Textarea, useToast } from '@studio/ui';
import { ArrowLeft, Download } from 'lucide-react';
import { useState } from 'react';
import { EvidencePreview } from '../../../../../components/evidence-preview.tsx';
import { FormError, GhostLink } from '../../../../../components/form-parts.tsx';
import { Messages } from '../../../../../components/messages.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import { captionOf, downloadEvidence } from '../../../../../lib/evidence.ts';
import { useAction, useLoaded } from '../../../../../lib/hooks.ts';
import { getPeerDraft, givePeerFeedback, type OpenPeerDraft } from '../../../../../lib/peers.ts';
import { firstNameOf } from '../../../../../lib/review.ts';

const NOTHING = { works: '', change: '', question: '' };

function FeedbackForm({ draft, onSent }: { draft: OpenPeerDraft; onSent: () => void }) {
  const toast = useToast();
  const name = firstNameOf(draft.student);
  const [text, setText] = useState(NOTHING);
  const { pending, error, onSubmit } = useAction(async () => {
    await givePeerFeedback(draft.id, text);
    setText(NOTHING);
    toast({ kind: 'success', title: `Sent to ${name}` });
    onSent();
  });
  const field = (key: keyof typeof NOTHING, label: string, hint: string) => (
    <Textarea
      label={label}
      hint={hint}
      maxLength={1200}
      required={key !== 'question'}
      value={text[key]}
      error={error?.field(key)}
      onChange={({ target }) => {
        setText({ ...text, [key]: target.value });
      }}
    />
  );
  return (
    <form className="s-card flex flex-col gap-4 p-6" onSubmit={onSubmit}>
      <h2 className="s-h2">What do you think?</h2>
      {field('works', 'What works', 'One thing you would keep.')}
      {field('change', 'What you would change', 'One thing, and how.')}
      {field('question', 'A question (optional)', 'Something you wanted to know.')}
      <div>
        <Button type="submit" variant="primary" loading={pending}>
          Send to {name}
        </Button>
      </div>
      <FormError>{error?.summary}</FormError>
    </form>
  );
}

/** A classmate's draft, while the course lead lets others read it (FR-FDB-005). */
export function PeerDraft({ id }: { id: string }) {
  const [round, setRound] = useState(0);
  const { data: draft, error } = useLoaded(getPeerDraft, id, round);
  const download = useAction(() => downloadEvidence(id, draft?.artifact.current.versionNo ?? 1));
  if (!draft) {
    return (
      <div className="p-5 md:p-8">
        <Waking error={error} />
      </div>
    );
  }
  const { artifact, messages, student } = draft;
  return (
    <div className="flex flex-col gap-6 px-4 py-8 md:px-8">
      <div>
        <GhostLink href="/studio/evidence">
          <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
          Evidence
        </GhostLink>
      </div>
      <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <header>
            <h1 className="s-h1 break-words">{draft.title}</h1>
            <p className="s-muted">A draft by {student}</p>
          </header>
          <div
            className="evidence-card__preview queue__preview"
            role="img"
            aria-label={`Start of ${artifact.current.fileName}`}
          >
            <EvidencePreview evidence={artifact} />
          </div>
          <p className="s-small s-muted">{captionOf(artifact)}</p>
          {artifact.description && (
            <p className="break-words whitespace-pre-wrap">{artifact.description}</p>
          )}
          <div>
            <Button
              loading={download.pending}
              icon={<Download size={20} strokeWidth={1.75} aria-hidden />}
              onClick={download.run}
            >
              Download the file
            </Button>
            <FormError>{download.error?.message}</FormError>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {messages.length > 0 && <Messages messages={messages} student={student} />}
          <FeedbackForm
            draft={draft}
            onSent={() => {
              setRound((before) => before + 1);
            }}
          />
        </div>
      </div>
    </div>
  );
}
