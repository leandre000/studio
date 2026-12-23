import { Check, CloudOff, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { DraftState } from '../lib/draft-saver.ts';
import type { SectionSync, SyncState } from '../lib/section-sync.ts';

/** A text that is only kept online has no `onDevice`. */
function saveText(state: SyncState | DraftState) {
  const onDevice = 'onDevice' in state && state.onDevice;
  const problem = 'problem' in state ? state.problem : undefined;
  switch (state.status) {
    case 'saved':
      return { icon: Check, text: onDevice ? 'Saved on this device and online' : 'Saved' };
    case 'saving':
      return { icon: LoaderCircle, text: 'Saving' };
    case 'offline':
      return onDevice
        ? { icon: CloudOff, text: 'Offline. Saved on this device' }
        : { icon: TriangleAlert, text: 'Not saved. Keep this page open' };
    case 'conflict':
      return { icon: TriangleAlert, text: 'Changed on another device' };
    case 'failed':
      return { icon: TriangleAlert, text: `Not saved online. ${problem ?? ''}` };
  }
}

export function SaveIndicator({ state }: { state: SyncState | DraftState }) {
  const { icon: Icon, text } = saveText(state);
  return (
    <p
      role="status"
      // On a phone, a row of its own. The page would jump whenever the text gets longer.
      className={`s-small flex w-full items-center gap-2 md:w-auto ${state.status === 'saved' ? 'text-ok' : ''}`}
    >
      <Icon size={18} strokeWidth={1.75} aria-hidden className="shrink-0" />
      {text}
    </p>
  );
}

export const useSync = (sync: SectionSync) =>
  useSyncExternalStore(sync.subscribe, sync.getState, sync.getState);

/** Says whether the writing is safe, on this device and online. */
export const SectionState = ({ sync }: { sync: SectionSync }) => (
  <SaveIndicator state={useSync(sync)} />
);
