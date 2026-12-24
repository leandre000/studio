import { Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const Finder = dynamic(async () => (await import('./finder.tsx')).Finder);

/** Opens the search, also with Ctrl and K. */
export function FinderButton({ inMenu = false }: { inMenu?: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    // The one in the menu is always there, so it listens for both.
    if (!inMenu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setIsOpen(true);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [inMenu]);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-keyshortcuts={inMenu ? 'Control+K' : undefined}
        className={
          inMenu
            ? 'rail-link w-full cursor-pointer'
            : 's-btn s-btn--secondary s-btn--icon bg-(--surface)'
        }
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <Search size={inMenu ? 20 : 22} strokeWidth={1.75} aria-hidden />
        <span className={inMenu ? '' : 'sr-only'}>Find</span>
        {inMenu && (
          <span aria-hidden className="s-small ml-auto font-normal">
            Ctrl K
          </span>
        )}
      </button>
      {isOpen && (
        <Finder
          onClose={() => {
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
}
