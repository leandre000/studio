import { citationOf, type Source } from '@studio/shared';
import { Button, Dialog, Input } from '@studio/ui';
import { useId, useState } from 'react';
import { FormError } from '../../../../../components/form-parts.tsx';
import { useAction, useLoaded } from '../../../../../lib/hooks.ts';
import {
  addSource,
  changeSource,
  getSources,
  removeSource,
  type SourceDetails,
} from '../../../../../lib/sources.ts';

/** Picks a source to cite, or adds one (FR-WBK-008). */
export function SourceDialog({
  onChoose,
  onChanged,
  onClose,
}: {
  onChoose: (source: Source) => void;
  /** Sources were corrected, so the citations of them may have to change. */
  onChanged: () => void;
  onClose: () => void;
}) {
  const [round, setRound] = useState(0);
  const { data: sources, error } = useLoaded(getSources, String(round));
  const [open, setOpen] = useState<Source | 'new'>();

  if (open) {
    return (
      <SourceForm
        source={open === 'new' ? undefined : open}
        onClose={() => {
          setOpen(undefined);
        }}
        onSaved={(source) => {
          if (open === 'new' && source) {
            onChoose(source);
            return;
          }
          setOpen(undefined);
          setRound((before) => before + 1);
          onChanged();
        }}
      />
    );
  }
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Cite a source"
      description="It stands in your text, and in your list of references."
      actions={
        <Button
          variant={sources?.length === 0 ? 'primary' : 'secondary'}
          onClick={() => {
            setOpen('new');
          }}
        >
          Add a new source
        </Button>
      }
    >
      <FormError>{error?.message}</FormError>
      {!sources && !error && <p role="status">Looking for your sources</p>}
      {sources?.length === 0 && <p>Add the first paper, book or website that you used.</p>}
      <ul className="flex flex-col gap-2">
        {sources?.map((source) => (
          <li key={source.id} className="border-line flex flex-col gap-1 border-b py-3">
            <p className="font-bold">{source.title}</p>
            <p className="s-small s-muted">{citationOf(source)}</p>
            <div className="flex gap-2">
              <Button
                onClick={() => {
                  onChoose(source);
                }}
              >
                Cite<span className="sr-only"> {source.title}</span>
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setOpen(source);
                }}
              >
                Correct<span className="sr-only"> {source.title}</span>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

const detailsFrom = (fields: Fields): SourceDetails => ({
  authors: fields.authors
    .split(';')
    .map((author) => author.trim())
    .filter(Boolean),
  year: fields.year === '' ? null : Number(fields.year),
  title: fields.title,
  publishedIn: fields.publishedIn,
  url: fields.url.trim() || null,
});

interface Fields {
  authors: string;
  year: string;
  title: string;
  publishedIn: string;
  url: string;
}

function SourceForm({
  source,
  onClose,
  onSaved,
}: {
  source: Source | undefined;
  onClose: () => void;
  /** `undefined` when it was removed. */
  onSaved: (source: Source | undefined) => void;
}) {
  const formId = useId();
  const [fields, setFields] = useState<Fields>({
    authors: source?.authors.join('; ') ?? '',
    year: source?.year?.toString() ?? '',
    title: source?.title ?? '',
    publishedIn: source?.publishedIn ?? '',
    url: source?.url ?? '',
  });
  const save = useAction(async () => {
    const details = detailsFrom(fields);
    const id = source?.id ?? (await addSource(details)).id;
    if (source) await changeSource(id, details);
    onSaved({ id, ...details });
  });
  const remove = useAction(async () => {
    if (source) await removeSource(source.id);
    onSaved(undefined);
  });
  const field = (name: keyof Fields) => ({
    value: fields[name],
    error: save.error?.field(name),
    onChange: ({ target }: { target: HTMLInputElement }) => {
      setFields({ ...fields, [name]: target.value });
    },
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={source ? 'Correct this source' : 'Add a source'}
      description="Copy it from the first page of the paper, or from the website."
      actions={
        <>
          <Button variant="primary" type="submit" form={formId} loading={save.pending}>
            {source ? 'Save' : 'Add and cite'}
          </Button>
          {source && (
            <Button variant="danger" loading={remove.pending} onClick={remove.run}>
              Remove it
            </Button>
          )}
        </>
      }
    >
      <form id={formId} onSubmit={save.onSubmit} className="flex flex-col gap-4">
        <Input
          label="Authors"
          hint="Family name first, such as Uwase, A. Put ; between two authors."
          required
          {...field('authors')}
        />
        <Input label="Title" required maxLength={500} {...field('title')} />
        <Input
          label="Year"
          type="number"
          inputMode="numeric"
          min={1000}
          max={2100}
          hint="Leave it empty if there is none."
          {...field('year')}
        />
        <Input label="Journal, publisher or website" maxLength={300} {...field('publishedIn')} />
        <Input label="Web address" type="url" hint="With https://" {...field('url')} />
        <FormError>{save.error?.summary ?? remove.error?.message}</FormError>
      </form>
    </Dialog>
  );
}
