import type { LiveScreen } from '@studio/shared';
import { Button, Select } from '@studio/ui';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { useChange } from '../../../../../components/use-change.ts';
import { countOf } from '../../../../../lib/courses.ts';
import { usePolled } from '../../../../../lib/hooks.ts';
import {
  getProjection,
  newCode,
  revokeCode,
  showOnScreen,
  type LiveConsole,
  type ScreenChoice,
} from '../../../../../lib/live.ts';

interface Parts {
  data: LiveConsole;
  onChanged: () => void;
}

const LOOK_MS = 2_000;
const pace = () => LOOK_MS;

const SHOWN: Record<LiveScreen, string> = {
  blank: 'Nothing',
  spotlight: 'A student',
  slides: 'The slides',
  summary: 'How far the class is',
};

/** The words of the student who is shown, small, so that the host sees what everybody sees. */
function Preview({ data }: { data: LiveConsole }) {
  const { data: now } = usePolled(getProjection, data.session.id, pace);
  const shown = now?.spotlight;
  return (
    <div data-theme="dark" className="text-text rounded-xl bg-(--bg-deep) p-4">
      <p className="font-bold">
        {shown ? (shown.firstName ?? `Participant ${shown.number}`) : SHOWN[data.screen]}
      </p>
      {shown && (
        <p className="line-clamp-6 break-words whitespace-pre-line">
          {shown.contentMd ?? 'Waiting for the first words...'}
        </p>
      )}
    </div>
  );
}

export function ClassScreen({ data, onChanged }: Parts) {
  const { session, screen, participants, spotlightUserId, exercises } = data;
  const { pending, run } = useChange(onChanged);
  const show = (choice: ScreenChoice) => {
    run(() => showOnScreen(session.id, choice));
  };
  const sharing = participants.filter((one) => one.sharing && one.userId !== spotlightUserId);
  const shown = participants.find(({ userId }) => userId === spotlightUserId);
  return (
    <section className="s-card s-card--flat flex flex-col gap-4 p-5" aria-busy={pending}>
      <h2 className="s-h3">On the class screen</h2>
      <Preview data={data} />
      {shown && !shown.showsName && (
        <p className="s-small s-muted">{shown.fullName} has not agreed to show a name.</p>
      )}
      {session.classOf && (
        <Select
          label={shown ? 'Show another student' : 'Show a student'}
          value=""
          placeholder={`Choose from ${sharing.length} sharing`}
          {...(sharing.length === 0 && {
            disabledReason: shown
              ? 'Nobody else shares now'
              : 'Nobody shares yet. Students decide.',
          })}
          options={sharing.map(({ userId, fullName }) => ({ value: userId, label: fullName }))}
          onValueChange={(userId) => {
            if (userId) show({ show: 'spotlight', userId });
          }}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {screen !== 'blank' && (
          <Button
            onClick={() => {
              show({ show: 'blank' });
            }}
          >
            Blank the screen
          </Button>
        )}
        {screen !== 'summary' && exercises.some(({ openedAt }) => openedAt) && (
          <Button
            onClick={() => {
              show({ show: 'summary' });
            }}
          >
            Show how far the class is
          </Button>
        )}
      </div>
    </section>
  );
}

/** Opens the class screen on a computer where nobody signs in (FR-LIV-012). */
export function ScreenCodes({ data: { session, codes }, onChanged }: Parts) {
  const [issued, setIssued] = useState<{ id: string; code: string }>();
  const { pending, run } = useChange(onChanged);
  const connected = codes.filter(({ opened }) => opened).length;
  // Used, taken back or too old. Until the list has it, it is new.
  const listed = codes.find(({ id }) => id === issued?.id);
  const code = issued && !listed?.opened ? issued.code : undefined;
  return (
    <section className="s-card s-card--flat flex flex-col items-start gap-3 p-5">
      <h2 className="s-h3">Projector</h2>
      {code ? (
        <>
          <p className="font-mono text-3xl font-extrabold tracking-wide">{code}</p>
          <p className="s-small s-muted">
            On the projector computer, open <strong>{`${location.host}/live`}</strong> and type
            this. It works once, within ten minutes, and only shows the class screen.
          </p>
        </>
      ) : (
        <p className="s-muted">
          Show the class screen on any computer, without signing in there. A second room gets a code
          of its own. All codes stop working when the session ends.
        </p>
      )}
      {connected > 0 && <p>{countOf(connected, 'screen')} connected</p>}
      <span className="flex flex-wrap gap-2">
        <Button
          loading={pending}
          onClick={() => {
            run(async () => {
              setIssued(await newCode(session.id));
            });
          }}
        >
          {code ? 'New code' : 'Get a code'}
        </Button>
        <a
          href={`/live/${session.id}/projection`}
          target="_blank"
          rel="noreferrer"
          className="s-btn s-btn--ghost"
        >
          Open the screen here
          <ExternalLink size={18} strokeWidth={1.75} aria-hidden />
        </a>
        {codes.length > 0 && (
          <Button
            variant="ghost"
            loading={pending}
            onClick={() => {
              setIssued(undefined);
              run(() => Promise.all(codes.map(({ id }) => revokeCode(id))));
            }}
          >
            {connected > 0 ? 'Turn all screens off' : 'Take the code back'}
          </Button>
        )}
      </span>
    </section>
  );
}
