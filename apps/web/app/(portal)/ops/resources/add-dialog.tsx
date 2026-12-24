import { RESOURCE_KINDS, type ResourceKind } from '@studio/shared';
import { Button, Dialog, Input, Select } from '@studio/ui';
import { useRef, useState } from 'react';
import { FormError } from '../../../../components/form-parts.tsx';
import { getCourse, getPathway } from '../../../../lib/courses.ts';
import { problemWith } from '../../../../lib/evidence.ts';
import type { Slot } from '../../../../lib/files.ts';
import { useAction, useLoaded } from '../../../../lib/hooks.ts';
import { KIND_NAMES, startResource } from '../../../../lib/resources.ts';

const FIRST_COURSE = 'RES 101';
const kinds = RESOURCE_KINDS.map((value) => ({ value, label: KIND_NAMES[value] }));

function ModuleChoice({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (moduleId: string) => void;
}) {
  const [courseCode, setCourseCode] = useState<string>(FIRST_COURSE);
  const { data: pathway } = useLoaded(getPathway, '');
  const { data: course } = useLoaded(getCourse, courseCode);
  return (
    <>
      <Select
        label="Course"
        value={courseCode}
        options={(pathway?.courses ?? []).map(({ code, title: name }) => ({
          value: code,
          label: `${code}, ${name}`,
        }))}
        onValueChange={(code) => {
          setCourseCode(code);
          onChange('');
        }}
      />
      <Select
        label="Module"
        value={value}
        error={error}
        {...(course?.modules.length === 0 && { disabledReason: 'This course has no modules yet' })}
        options={(course?.modules ?? []).map(({ id, position, title: name }) => ({
          value: id,
          label: `${position}. ${name}`,
        }))}
        onValueChange={onChange}
      />
    </>
  );
}

export function AddDialog({
  trackId,
  maxMegabytes,
  onStarted,
  onClose,
}: {
  /** For the lessons of this track, and not for a module. */
  trackId?: string;
  maxMegabytes: number;
  onStarted: (slot: Slot, file: File) => void;
  onClose: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState<string>();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ResourceKind>('slides');
  const [moduleId, setModuleId] = useState('');
  const { pending, error, run } = useAction(async () => {
    if (!file) {
      setProblem('Choose a file first.');
      return;
    }
    onStarted(
      await startResource(file, {
        title,
        kind,
        place: trackId === undefined ? { moduleId } : { trackId },
      }),
      file,
    );
  });

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={trackId === undefined ? 'Add a teaching file' : 'Add a file to this lesson'}
      description={
        trackId === undefined
          ? 'Students who have joined the course can read it. They cannot change it.'
          : 'Staff can read it. Students never see it.'
      }
      actions={
        <>
          <Button variant="primary" loading={pending} loadingLabel="Starting..." onClick={run}>
            Add the file
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => picker.current?.click()}>
          {file ? 'Choose another file' : 'Choose a file'}
        </Button>
        <span className="min-w-0 flex-1 break-words">
          {file ? file.name : `PDF, PowerPoint, Word, Excel and more, up to ${maxMegabytes} MB`}
        </span>
        <input
          ref={picker}
          type="file"
          hidden
          aria-label="The file"
          onChange={({ target }) => {
            const [chosen] = target.files ?? [];
            target.value = '';
            if (!chosen) return;
            const wrong = problemWith(chosen, maxMegabytes);
            setProblem(wrong);
            if (wrong) return;
            setFile(chosen);
            if (!title) setTitle(chosen.name.replace(/\.[^.]*$/, ''));
          }}
        />
      </div>
      <FormError>{problem}</FormError>
      <Input
        label="Title"
        value={title}
        maxLength={200}
        required
        error={error?.field('title')}
        onChange={({ target }) => {
          setTitle(target.value);
        }}
      />
      <Select
        label="What it is"
        value={kind}
        options={kinds}
        onValueChange={(value) => {
          setKind(RESOURCE_KINDS.find((known) => known === value) ?? 'other');
        }}
      />
      {trackId === undefined && (
        <ModuleChoice value={moduleId} error={error?.field('moduleId')} onChange={setModuleId} />
      )}
      <FormError>{error?.summary}</FormError>
    </Dialog>
  );
}
