import { Checkbox, Input } from '@studio/ui';
import { useId } from 'react';
import type { ApiError } from '../../../../lib/api.ts';
import { getCoverage, type EvidenceDetails } from '../../../../lib/evidence.ts';
import { useLoaded } from '../../../../lib/hooks.ts';

/** What a student says about a file. The same for a new one and for changing it later. */
export function DetailsForm({
  course,
  details,
  error,
  onChange,
}: {
  course: string;
  details: EvidenceDetails;
  error: ApiError | undefined;
  onChange: (details: EvidenceDetails) => void;
}) {
  const { data } = useLoaded(getCoverage, course);
  const noteId = useId();
  const byModule = Map.groupBy(data?.outcomes ?? [], ({ moduleTitle }) => moduleTitle);
  const { title, description, capturedOn, outcomeIds } = details;
  const outcomeError = error?.field('outcomeIds');
  return (
    <>
      <Input
        label="Title"
        value={title}
        maxLength={200}
        required
        error={error?.field('title')}
        onChange={({ target }) => {
          onChange({ ...details, title: target.value });
        }}
      />
      <fieldset className="flex flex-col gap-3" aria-describedby={outcomeError && noteId}>
        <legend className="mb-1 font-bold">What is this evidence for?</legend>
        {outcomeError && (
          <p id={noteId} className="s-error">
            {outcomeError}
          </p>
        )}
        <div className="flex max-h-[260px] flex-col gap-3 overflow-y-auto rounded-2xl bg-(--disc) p-4">
          {[...byModule].map(([moduleTitle, outcomes]) => (
            <div key={moduleTitle}>
              <p className="s-small s-muted">{moduleTitle}</p>
              {outcomes.map((outcome) => (
                <Checkbox
                  key={outcome.id}
                  label={`${outcome.code} ${outcome.title}`}
                  checked={outcomeIds.includes(outcome.id)}
                  onCheckedChange={(checked) => {
                    const others = outcomeIds.filter((id) => id !== outcome.id);
                    onChange({
                      ...details,
                      outcomeIds: checked ? [...others, outcome.id] : others,
                    });
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </fieldset>
      <Input
        label="Day it was collected"
        type="date"
        hint="Leave it empty if there was no day."
        value={capturedOn ?? ''}
        error={error?.field('capturedOn')}
        onChange={({ target }) => {
          onChange({ ...details, capturedOn: target.value || null });
        }}
      />
      <Input
        label="Note"
        hint="Anything your reviewer should know."
        value={description}
        maxLength={2000}
        error={error?.field('description')}
        onChange={({ target }) => {
          onChange({ ...details, description: target.value });
        }}
      />
    </>
  );
}
