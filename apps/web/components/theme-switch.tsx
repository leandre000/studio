'use client';

import type { Theme } from '@studio/shared';
import { Check, Droplet, Monitor, Moon, Palette, Sun, type LucideIcon } from 'lucide-react';
import { use, useEffect, useId, useRef, useState } from 'react';
import { appearanceHere, chooseThemeHere } from '../lib/appearance.ts';
import { PortalSessionContext } from './portal-session.tsx';
import { useAppearance } from './use-appearance.ts';

export const THEME_CHOICES: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'blue', label: 'Blue', icon: Droplet },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'light', label: 'White', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
];

function Menu({
  theme,
  choose,
  inMenu,
}: {
  theme: () => Theme;
  choose: (theme: Theme) => void;
  inMenu: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Read when it opens, since the page is drawn before anybody knows what this device has.
  const [current, setCurrent] = useState<Theme>();
  const id = useId();
  const all = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = ({ target }: Event) => {
      if (!all.current?.contains(target as Node)) setIsOpen(false);
    };
    const closeOnEscape = ({ key }: KeyboardEvent) => {
      if (key !== 'Escape') return;
      setIsOpen(false);
      button.current?.focus();
    };
    // Also when the keyboard moves on.
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);
  return (
    <div ref={all} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={isOpen}
        aria-controls={id}
        className={
          inMenu
            ? 'rail-link w-full cursor-pointer'
            : 's-btn s-btn--secondary s-btn--icon bg-(--surface)'
        }
        onClick={() => {
          setCurrent(theme());
          setIsOpen(!isOpen);
        }}
      >
        <Palette size={inMenu ? 20 : 22} strokeWidth={1.75} aria-hidden />
        <span className={inMenu ? '' : 'sr-only'}>Theme</span>
      </button>
      <div
        id={id}
        role="group"
        aria-label="Theme"
        hidden={!isOpen}
        className={`theme-menu ${inMenu ? 'inset-x-0 bottom-full mb-2' : 'top-full right-0 mt-2 w-48'}`}
      >
        {THEME_CHOICES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === current}
            className="theme-choice"
            onClick={() => {
              setCurrent(value);
              choose(value);
            }}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden />
            {label}
            {value === current && <Check size={20} aria-hidden className="ml-auto" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function SignedInSwitch({ inMenu }: { inMenu: boolean }) {
  const { appearance, change } = useAppearance();
  return (
    <Menu
      inMenu={inMenu}
      theme={() => appearance.theme}
      choose={(theme) => {
        change({ theme });
      }}
    />
  );
}

/** Blue, Dark, White or as the device is set. It works before signing in too. */
export function ThemeSwitch({ inMenu = false }: { inMenu?: boolean }) {
  if (use(PortalSessionContext)) return <SignedInSwitch inMenu={inMenu} />;
  return <Menu inMenu={inMenu} theme={() => appearanceHere().theme} choose={chooseThemeHere} />;
}
