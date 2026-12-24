'use client';

import { Button } from '@studio/ui';
import { Download } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';

/** Chrome's and Edge's own question, which `public/theme.js` keeps for this button. */
interface Question extends Event {
  prompt: () => Promise<unknown>;
}
declare global {
  interface Window {
    installQuestion?: Question | undefined;
  }
}

const watch = (changed: () => void) => {
  const standalone = matchMedia('(display-mode: standalone)');
  standalone.addEventListener('change', changed);
  addEventListener('appinstalled', changed);
  return () => {
    standalone.removeEventListener('change', changed);
    removeEventListener('appinstalled', changed);
  };
};
const isApp = () => matchMedia('(display-mode: standalone)').matches;

/** Whether this page is shown by the installed studio. */
export const useIsInstalled = () => useSyncExternalStore(watch, isApp, () => false);

const STEPS = {
  iphone: [
    'Open this page in Safari.',
    'Press Share, the square with an arrow that points up.',
    'Choose “Add to Home Screen”, then “Add”.',
  ],
  android: [
    'Open the menu of your browser, the three dots.',
    'Choose “Install app” or “Add to Home screen”.',
  ],
  mac: ['Open this page in Safari.', 'Choose “File” at the top, then “Add to Dock”.'],
  computer: [
    'Open this page in Chrome or Edge.',
    'Press the small screen with an arrow at the end of the address bar.',
    'Choose “Install”.',
  ],
} as const;

const stepsHere = () => {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iphone|ipad/i.test(userAgent)) return STEPS.iphone;
  // An iPad says that it is a Mac.
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return STEPS.iphone;
  if (/android/i.test(userAgent)) return STEPS.android;
  return /macintosh.*version\/.*safari/i.test(userAgent) ? STEPS.mac : STEPS.computer;
};

/** Puts the studio on the phone or computer. It asks the browser, or says how (FR-ENG-007). */
export function InstallApp() {
  const isInstalled = useIsInstalled();
  const [steps, setSteps] = useState<readonly string[]>();
  if (isInstalled) return null;
  const install = () => {
    const question = window.installQuestion;
    if (!question) {
      setSteps(steps ? undefined : stepsHere());
      return;
    }
    // A browser answers it only once.
    window.installQuestion = undefined;
    void question.prompt();
  };
  return (
    <div className="flex max-w-[420px] flex-col items-start gap-4">
      <Button
        icon={<Download size={20} strokeWidth={1.75} aria-hidden />}
        aria-expanded={steps !== undefined}
        onClick={install}
      >
        Install the app
      </Button>
      {steps && (
        <div role="status" className="s-card s-card--flat flex flex-col gap-3">
          <p className="font-bold">On this device:</p>
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
