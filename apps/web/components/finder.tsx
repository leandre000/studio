import { can } from '@studio/shared';
import { Dialog, DialogClose, Button, Input } from '@studio/ui';
import { UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLoaded } from '../lib/hooks.ts';
import { getStudents } from '../lib/insight.ts';
import { portalFor, settingsOf, visibleGroups } from '../lib/portals.ts';
import { LaterLink } from './later-link.tsx';
import { usePortalSession } from './portal-session.tsx';

const MOST_SHOWN = 8;
const nobody = () => Promise.resolve({ students: [] });

/** Every word has to be the start of a word, so that "di ke" finds Diane Keza. */
const fits = (name: string, words: readonly string[]) => {
  const parts = name.toLocaleLowerCase().split(/[\s-]+/);
  return words.every((word) => parts.some((part) => part.startsWith(word)));
};

/** Goes to any page or student from anywhere, for staff. */
export function Finder({ onClose }: { onClose: () => void }) {
  const { roles } = usePortalSession().session;
  const router = useRouter();
  const [text, setText] = useState('');
  const { data, error } = useLoaded(can(roles, 'workbook.read_student') ? getStudents : nobody, '');
  const words = text.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const portal = portalFor(roles);
  const pages = visibleGroups(portal, roles).flatMap(({ sections }) => sections);
  const found = [
    ...pages.map(({ href, label, icon }) => ({ href, label, note: '', icon })),
    { href: settingsOf(portal), label: 'Your settings', note: '', icon: UserRound },
    ...(words.length === 0 ? [] : (data?.students ?? [])).map(({ id, fullName, cohorts }) => ({
      href: `/ops/students/${id}`,
      label: fullName,
      note: cohorts.map(({ name }) => name).join(', '),
      icon: UserRound,
    })),
  ].filter(({ label }) => fits(label, words));
  const shown = found.slice(0, MOST_SHOWN);
  const [first] = shown;
  return (
    <Dialog
      open
      onOpenChange={onClose}
      title="Find"
      description="A page, or a student by name."
      actions={
        <DialogClose>
          <Button>Close</Button>
        </DialogClose>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!first || words.length === 0) return;
          router.push(first.href);
          onClose();
        }}
      >
        <Input
          label="Page or student"
          type="search"
          autoComplete="off"
          value={text}
          maxLength={100}
          onChange={({ target }) => {
            setText(target.value);
          }}
        />
      </form>
      <ul aria-label="Found" className="flex flex-col gap-1">
        {shown.map(({ href, label, note, icon: Icon }) => (
          <li key={href}>
            <LaterLink href={href} className="found-link" onClick={onClose}>
              <Icon size={20} strokeWidth={1.75} aria-hidden />
              <span className="min-w-0">
                {label}
                {note && <span className="s-small s-muted block font-normal">{note}</span>}
              </span>
            </LaterLink>
          </li>
        ))}
      </ul>
      <p role="status" className="s-small s-muted">
        {error && 'The students could not be loaded, so only pages are found.'}
        {!error && shown.length === 0 && 'Nothing has that name.'}
        {found.length > MOST_SHOWN && words.length > 0 && 'There are more. Type a little more.'}
      </p>
    </Dialog>
  );
}
