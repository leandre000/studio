import { Button, Input, useToast } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { useAction } from '../../../../lib/hooks.ts';
import type { Member } from '../../../../lib/people.ts';
import { erasePerson, exportPerson } from '../../../../lib/privacy.ts';
import { saveFile } from '../../../../lib/save-file.ts';

/** What somebody can ask for about their own data (FR-ADM-007). */
export function PersonData({ person, onErased }: { person: Member; onErased: () => void }) {
  const toast = useToast();
  const [typed, setTyped] = useState<string>();
  const save = useAction(async () => {
    const { zip, missing } = await exportPerson(person.id);
    saveFile(`rcil-data-${person.id.slice(-4)}.zip`, zip);
    if (missing > 0) {
      toast({
        kind: 'problem',
        title: 'Some files could not be fetched',
        detail: 'data.json in the ZIP file names them. Try again later.',
      });
    } else toast({ kind: 'success', title: 'Their data is saved on this computer' });
  });
  const erase = useAction(async () => {
    await erasePerson(person.id);
    onErased();
  });
  const isSure = typed?.trim().toLowerCase() === person.email.toLowerCase();
  return (
    <section aria-label="Their data" className="flex flex-col gap-3">
      <h3 className="font-semibold">Their data</h3>
      {typed === undefined ? (
        <div className="flex flex-wrap gap-2">
          <Button loading={save.pending} loadingLabel="Collecting..." onClick={save.run}>
            Download their data
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setTyped('');
            }}
          >
            Erase this person
          </Button>
        </div>
      ) : (
        <>
          <p>
            Their account, workbooks, evidence and files go away for good. Feedback they gave to
            others stays, without their name. Nobody can undo this.
          </p>
          <Input
            label="Type their email address to erase them"
            value={typed}
            autoComplete="off"
            maxLength={254}
            onChange={({ target }) => {
              setTyped(target.value);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              loading={erase.pending}
              disabledReason={isSure ? undefined : 'The address has to match first'}
              onClick={erase.run}
            >
              Erase for good
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setTyped(undefined);
              }}
            >
              Keep them
            </Button>
          </div>
        </>
      )}
      <FormError>{(save.error ?? erase.error)?.message}</FormError>
    </section>
  );
}
