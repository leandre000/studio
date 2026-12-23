import { Button, Checkbox, useToast } from '@studio/ui';
import { Eye, Projector, Square } from 'lucide-react';
import { useState } from 'react';
import { useAction } from '../../../../../lib/hooks.ts';
import { startSharing, type LiveView } from '../../../../../lib/live.ts';
import { FormError } from '../../../../../components/form-parts.tsx';

/** Their yes comes first, and they can take it back at any moment (FR-LIV-005). */
export function Sharing({
  sessionId,
  me,
  onStarted,
  onStop,
}: {
  sessionId: string;
  me: NonNullable<LiveView['me']>;
  onStarted: () => void;
  onStop: () => void;
}) {
  const toast = useToast();
  const [showName, setShowName] = useState(false);
  const { pending, error, run } = useAction(async () => {
    await startSharing(sessionId, showName);
    onStarted();
  });
  if (!me.sharing) {
    return (
      <section aria-label="Sharing" className="flex flex-col items-start gap-3">
        <Checkbox label="Show my first name" checked={showName} onCheckedChange={setShowName} />
        <Button variant="primary" loading={pending} onClick={run}>
          Start sharing
        </Button>
        <p className="s-small s-muted">
          Your host can then put this answer on the class screen
          {showName ? '' : `, as Participant ${me.number}`}. Until you start, the class sees nothing
          of yours.
        </p>
        <FormError>{error?.message}</FormError>
      </section>
    );
  }
  const Icon = me.shown ? Projector : Eye;
  return (
    <section aria-label="Sharing" className="being-shown" data-shown={me.shown || undefined}>
      <Icon size={28} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--link)" />
      <div role="status" className="min-w-0 flex-[1_1_220px]">
        <p className="font-bold">
          {me.shown
            ? 'You are being shown on the class screen.'
            : 'You share. The class screen does not show you now.'}
        </p>
        <p className="s-muted">
          {me.showsName ? 'Your first name is with it.' : 'Your name is hidden.'} You can stop at
          any time.
        </p>
      </div>
      <Button
        variant={me.shown ? 'primary' : 'secondary'}
        icon={<Square size={18} strokeWidth={2} aria-hidden />}
        onClick={() => {
          onStop();
          toast({ kind: 'success', title: 'You no longer share' });
        }}
      >
        Stop sharing
      </Button>
    </section>
  );
}
