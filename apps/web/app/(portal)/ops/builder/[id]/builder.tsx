'use client';

import type { CourseCode } from '@studio/shared';
import { Button, StatusBadge } from '@studio/ui';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { LaterLink } from '../../../../../components/later-link.tsx';
import { SaveIndicator } from '../../../../../components/save-indicator.tsx';
import { Waking } from '../../../../../components/waking.tsx';
import {
  asStudentsSee,
  contentOf,
  getCourseVersion,
  getCourseVersions,
  saveDraft,
  type Content,
  type CourseVersion,
  type DraftModule,
} from '../../../../../lib/builder.ts';
import { countOf } from '../../../../../lib/courses.ts';
import { DraftSaver } from '../../../../../lib/draft-saver.ts';
import { useLoaded } from '../../../../../lib/hooks.ts';
import { CourseView } from '../../../studio/courses/[code]/course.tsx';
import { DiscardDialog, PublishDialog } from './dialogs.tsx';
import { ModuleForm, OutcomeForm, Prerequisites } from './forms.tsx';
import { Outline, type Selection } from './outline.tsx';

const load = async (id: string) => {
  const [version, { courses }] = await Promise.all([getCourseVersion(id), getCourseVersions()]);
  return { version, titles: new Map(courses.map(({ code, title }) => [code, title])) };
};
type Titles = ReadonlyMap<CourseCode, string>;

const NOTHING_BEFORE = 'Nobody is on this course yet.';

function whoIsWhere({ students, status, versionNo }: CourseVersion): string {
  if (status === 'draft') {
    if (students.length === 0) return `${NOTHING_BEFORE} Students can start once you publish.`;
    const parts = students.map(
      ({ count, versionNo: on }) => `${countOf(count, 'student')} on version ${on}`,
    );
    return `${parts.join(' and ')} will stay there. New students start on this one once you publish.`;
  }
  const here = students.find((entry) => entry.versionNo === versionNo)?.count ?? 0;
  return status === 'published'
    ? `Published, with ${countOf(here, 'student')}. New students start on this version.`
    : `An earlier version, with ${countOf(here, 'student')}.`;
}

function StudentView({
  version,
  content,
  titles,
}: {
  version: CourseVersion;
  content: Content;
  titles: Titles;
}) {
  return (
    <div className="s-card s-card--flat overflow-hidden p-0">
      <CourseView course={asStudentsSee(version, content, titles)} files={[]} canWrite={false} />
    </div>
  );
}

function Editor({ version, titles }: { version: CourseVersion; titles: Titles }) {
  const [content, setContent] = useState(() => contentOf(version));
  const [saver] = useState(
    () =>
      new DraftSaver<Content>(version.revision, content, (revision, latest) =>
        saveDraft(version.id, revision, latest),
      ),
  );
  const state = useSyncExternalStore(saver.subscribe, saver.getState, saver.getState);
  const [selection, setSelection] = useState<Selection>();
  const [isPreview, setIsPreview] = useState(false);
  const [dialog, setDialog] = useState<'publish' | 'discard'>();

  useEffect(
    () => () => {
      void saver.flush();
    },
    [saver],
  );
  const isSafe = state.status === 'saved';
  useEffect(() => {
    if (isSafe) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    addEventListener('beforeunload', ask);
    return () => {
      removeEventListener('beforeunload', ask);
    };
  }, [isSafe]);

  const change = (next: Content) => {
    setContent(next);
    saver.change(next);
  };
  const changeModule = (next: DraftModule) => {
    change({
      ...content,
      modules: content.modules.map((module) => (module.id === next.id ? next : module)),
    });
  };
  const moduleIndex = content.modules.findIndex(({ id }) => id === selection?.moduleId);
  const module = content.modules[moduleIndex];
  const outcomeIndex = module?.outcomes.findIndex(({ key }) => key === selection?.key) ?? -1;
  const outcome = module?.outcomes[outcomeIndex];

  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="flex-[1_1_320px] text-2xl leading-8 font-extrabold">
          {version.title}, version {version.versionNo}
        </h1>
        <Button
          aria-pressed={isPreview}
          onClick={() => {
            setIsPreview(!isPreview);
          }}
        >
          {isPreview ? 'Back to editing' : 'Preview as a student'}
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            setDialog('publish');
          }}
        >
          Publish version {version.versionNo}
        </Button>
      </header>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StatusBadge status="draft" />
        <p className="flex-[1_1_320px]">{whoIsWhere(version)}</p>
        <SaveIndicator state={state} />
      </div>
      {state.status === 'conflict' && (
        <div role="alert" className="flex flex-wrap items-center gap-4 rounded-2xl bg-(--disc) p-4">
          <p className="flex-[1_1_320px]">
            Somebody else changed this course while you had it open, so what you do here is no
            longer saved. Open it again to go on with their changes.
          </p>
          <Button
            onClick={() => {
              location.reload();
            }}
          >
            Open it again
          </Button>
        </div>
      )}
      {isPreview ? (
        <StudentView version={version} content={content} titles={titles} />
      ) : (
        <div className="builder">
          <Outline
            content={content}
            selection={selection}
            onSelect={setSelection}
            onChange={change}
          />
          <div className="flex min-w-0 flex-col gap-6">
            {module && outcome && (
              <OutcomeForm
                key={outcome.key}
                code={`${moduleIndex + 1}.${outcomeIndex + 1}`}
                outcome={outcome}
                onChange={(next) => {
                  changeModule({
                    ...module,
                    outcomes: module.outcomes.map((one) => (one.key === next.key ? next : one)),
                  });
                }}
              />
            )}
            {module && !outcome && (
              <ModuleForm
                key={module.id}
                position={moduleIndex + 1}
                module={module}
                onChange={changeModule}
              />
            )}
            {!module && (
              <Prerequisites
                course={version.code}
                titles={titles}
                chosen={content.prerequisites}
                onChange={(prerequisites) => {
                  change({ ...content, prerequisites });
                }}
              />
            )}
          </div>
        </div>
      )}
      <div>
        <Button
          variant="ghost"
          onClick={() => {
            setDialog('discard');
          }}
        >
          Throw this draft away
        </Button>
      </div>
      {dialog === 'publish' && (
        <PublishDialog
          version={version}
          content={content}
          saver={saver}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
      {dialog === 'discard' && (
        <DiscardDialog
          version={version}
          saver={saver}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
    </div>
  );
}

/** One version of a course: a draft to work on, or a published one to look at (FR-ADM-001). */
export function Builder({ id }: { id: string }) {
  const { data, error } = useLoaded(load, id);
  if (!data) return <Waking error={error} />;
  const { version, titles } = data;
  if (version.mayEdit) return <Editor key={id} version={version} titles={titles} />;
  return (
    <div className="flex flex-col gap-6 px-5 py-6 md:px-7">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-[1_1_320px]">
          <h1 className="text-2xl leading-8 font-extrabold">
            {version.title}, version {version.versionNo}
          </h1>
          <p className="s-muted">
            {version.status === 'draft'
              ? 'A draft by somebody else. You can look at it.'
              : whoIsWhere(version)}
          </p>
        </div>
        <LaterLink href="/ops/builder" className="s-btn s-btn--secondary">
          All courses
        </LaterLink>
      </header>
      <StudentView version={version} content={contentOf(version)} titles={titles} />
    </div>
  );
}
