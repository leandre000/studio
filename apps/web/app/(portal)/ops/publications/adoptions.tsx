import { ADOPTION_KINDS } from '@studio/shared';
import { Button, Dialog, IconButton, Input, Select } from '@studio/ui';
import { X } from 'lucide-react';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { useChange } from '../../../../components/use-change.ts';
import { useAction } from '../../../../lib/hooks.ts';
import { toField } from '../../../../lib/live.ts';
import {
  ADOPTION_NAMES,
  recordAdoption,
  removeAdoption,
  wholeDay,
  type StaffPaper,
} from '../../../../lib/publishing.ts';

const today = () => toField(new Date()).slice(0, 10);

function RecordDialog({
  paper,
  onDone,
  onClose,
}: {
  paper: StaffPaper;
  onDone: () => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<StaffPaper['adoptions'][number]['kind']>('research_brief');
  const [title, setTitle] = useState('');
  const [adoptedOn, setAdoptedOn] = useState(today);
  const { pending, error, run } = useAction(async () => {
    await recordAdoption(paper.id, { kind, title, adoptedOn });
    onDone();
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="RCIL uses this paper"
      description="The author sees it, and funders see how many papers are used. Name no private person."
      actions={
        <>
          <Button variant="primary" loading={pending} onClick={run}>
            Record it
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <Select
        label="Used in"
        value={kind}
        options={ADOPTION_KINDS.map((value) => ({ value, label: ADOPTION_NAMES[value] }))}
        onValueChange={(value) => {
          setKind(ADOPTION_KINDS.find((one) => one === value) ?? 'research_brief');
        }}
      />
      <Input
        label="Its name"
        value={title}
        maxLength={200}
        error={error?.field('title')}
        onChange={({ target }) => {
          setTitle(target.value);
        }}
      />
      <Input
        label="Since"
        type="date"
        value={adoptedOn}
        error={error?.field('adoptedOn')}
        onChange={({ target }) => {
          setAdoptedOn(target.value);
        }}
      />
      <FormError>{error?.summary}</FormError>
    </Dialog>
  );
}

/** Where RCIL uses an approved paper (FR-ANL-007). */
export function Adoptions({ paper, onChanged }: { paper: StaffPaper; onChanged: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  const { pending, run } = useChange(onChanged);
  return (
    <section aria-labelledby="adoptions" className="flex flex-col gap-2">
      <h2 id="adoptions" className="s-h3">
        Used by RCIL
      </h2>
      {paper.adoptions.length === 0 && (
        <p className="s-small s-muted">
          Not yet. Record it when a research brief or a community initiative builds on this paper.
        </p>
      )}
      <ul className="flex flex-col gap-1">
        {paper.adoptions.map(({ id, kind, title, adoptedOn }) => (
          <li key={id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 break-words">
              <span className="font-bold">{title}</span>
              <span className="s-small s-muted block">
                {ADOPTION_NAMES[kind]}, since {wholeDay(adoptedOn)}
              </span>
            </span>
            <IconButton
              label={`Take back: ${title}`}
              loading={pending}
              onClick={() => {
                run(() => removeAdoption(paper.id, id));
              }}
            >
              <X size={20} strokeWidth={1.75} aria-hidden />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button
        fullWidth
        onClick={() => {
          setIsAsking(true);
        }}
      >
        Record a use
      </Button>
      {isAsking && (
        <RecordDialog
          paper={paper}
          onDone={() => {
            setIsAsking(false);
            onChanged();
          }}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      )}
    </section>
  );
}
