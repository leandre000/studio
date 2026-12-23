import { Button, Checkbox, Dialog, Select } from '@studio/ui';
import { useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { countOf, type CourseSummary } from '../../../../lib/courses.ts';
import { isPhoto, startEvidence, type EvidenceDetails } from '../../../../lib/evidence.ts';
import { useAction } from '../../../../lib/hooks.ts';
import { DetailsForm } from './details-form.tsx';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kigali' }).format();

export function AddDialog({
  file,
  left,
  courses,
  onStarted,
  onClose,
}: {
  file: File;
  /** How many more files wait after this one. */
  left: number;
  courses: CourseSummary[];
  onStarted: (slot: { id: string; url: string }, file: File) => void;
  onClose: () => void;
}) {
  const [course, setCourse] = useState<string>(courses[0]?.code ?? '');
  const [keepLocation, setKeepLocation] = useState(false);
  const [details, setDetails] = useState<EvidenceDetails>(() => ({
    title: file.name.replace(/\.[^.]*$/, ''),
    description: '',
    capturedOn: today(),
    outcomeIds: [],
  }));
  const { pending, error, run } = useAction(async () => {
    onStarted(await startEvidence(file, details, keepLocation), file);
  });
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Add evidence"
      description={left > 0 ? `${file.name}, then ${countOf(left, 'more file')}` : file.name}
      actions={
        <>
          <Button variant="primary" loading={pending} loadingLabel="Starting..." onClick={run}>
            Add to the board
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Leave it out
          </Button>
        </>
      }
    >
      {courses.length > 1 && (
        <Select
          label="Course"
          value={course}
          options={courses.map(({ code, title }) => ({ value: code, label: title }))}
          onValueChange={(code) => {
            setCourse(code);
            setDetails({ ...details, outcomeIds: [] });
          }}
        />
      )}
      <DetailsForm course={course} details={details} error={error} onChange={setDetails} />
      {isPhoto(file) && (
        <Checkbox
          label="Keep where the photo was taken"
          hint="Otherwise we remove the location and everything else the camera hid in it."
          checked={keepLocation}
          onCheckedChange={setKeepLocation}
        />
      )}
      <FormError>{error?.summary}</FormError>
    </Dialog>
  );
}
