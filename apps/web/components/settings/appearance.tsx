'use client';

import { Button, GlassCard, Switch } from '@studio/ui';
import { canVibrate } from '../../lib/feedback.ts';
import { PULSE_HINT } from '../../lib/pulse.ts';
import { usePortalSession } from '../portal-session.tsx';
import { THEME_CHOICES } from '../theme-switch.tsx';
import { useAppearance } from '../use-appearance.ts';

export function Appearance() {
  const { session } = usePortalSession();
  const { appearance, change } = useAppearance();

  return (
    <GlassCard as="section" aria-labelledby="comfort" className="p-5 sm:p-7">
      <h2 id="comfort" className="s-h2 pb-3">
        Comfort
      </h2>
      <div
        role="group"
        aria-labelledby="theme"
        className="border-line flex flex-col gap-2 border-t py-4"
      >
        <span id="theme" className="font-semibold">
          Theme
        </span>
        <div className="flex flex-wrap gap-1">
          {THEME_CHOICES.map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              variant={value === appearance.theme ? 'secondary' : 'ghost'}
              aria-pressed={value === appearance.theme}
              icon={<Icon size={18} strokeWidth={1.75} aria-hidden />}
              onClick={() => {
                change({ theme: value });
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      {session.roles.includes('student') && (
        <div className="border-line border-t py-2">
          <Switch
            label="Calm mode"
            hint="Hides the writing ring, week streak, stars, achievements and Pulse."
            checked={appearance.calmMode}
            onCheckedChange={(calmMode) => {
              change({ calmMode });
            }}
          />
        </div>
      )}
      {session.roles.includes('student') && (
        <div className="border-line border-t py-2">
          <Switch
            label="Pulse"
            hint={`${PULSE_HINT} Only in classes whose course lead has opened it.`}
            checked={appearance.pulse}
            onCheckedChange={(pulse) => {
              change({ pulse });
            }}
          />
        </div>
      )}
      <div className="border-line border-t py-2">
        <Switch
          label="Reduce effects"
          hint="Turns off movement, blur and confetti."
          checked={appearance.reduceEffects}
          onCheckedChange={(reduceEffects) => {
            change({ reduceEffects });
          }}
        />
      </div>
      <div className="border-line border-t py-2">
        <Switch
          label="Data-saver"
          hint="Turns off effects. Photos load only when you tap them."
          checked={appearance.dataSaver}
          onCheckedChange={(dataSaver) => {
            change({ dataSaver });
          }}
        />
      </div>
      <div className="border-line border-t py-2">
        <Switch
          label="Sounds"
          hint="A soft tone when you press a button or reach something."
          checked={appearance.sound}
          onCheckedChange={(sound) => {
            change({ sound });
          }}
        />
      </div>
      <div className="border-line border-t py-2">
        <Switch
          label="Vibration"
          hint={`A small tap when you press a button.${canVibrate() ? '' : ' This device cannot do it. Your others may.'}`}
          checked={appearance.haptics}
          onCheckedChange={(haptics) => {
            change({ haptics });
          }}
        />
      </div>
    </GlassCard>
  );
}
