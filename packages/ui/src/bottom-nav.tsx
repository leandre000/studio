import { useEffect, useState, type ComponentType, type ReactNode } from 'react';

export interface NavLinkProps {
  href: string;
  className: string;
  'aria-current': 'page' | undefined;
  children: ReactNode;
}

export interface BottomNavProps {
  items: readonly {
    href: string;
    label: string;
    icon: ReactNode;
    /** The raised action in the middle. Use it once. */
    raised?: boolean;
  }[];
  /** The `href` of the page being shown. */
  current: string;
  /** The app's own link, so moving between pages does not reload. */
  link?: ComponentType<NavLinkProps> | 'a';
}

// A phone keyboard takes far more than this. Browser toolbars take less.
const KEYBOARD_MIN_HEIGHT = 150;

function useKeyboardOpen(): boolean {
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      // Multiplied by the scale, so that zooming in does not look like a keyboard.
      const covered = window.innerHeight - viewport.height * viewport.scale;
      setIsOpen(covered > KEYBOARD_MIN_HEIGHT);
    };
    update();
    viewport.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
    };
  }, []);
  return isOpen;
}

/** The student's phone navigation (TDB 3.13, rule 5). */
export function BottomNav({ items, current, link: Link = 'a' }: BottomNavProps) {
  const isKeyboardOpen = useKeyboardOpen();
  const currentIndex = items.findIndex((item) => item.href === current);
  return (
    <nav className="s-nav" aria-label="Main" hidden={isKeyboardOpen}>
      {items.map(({ href, label, icon, raised }) => (
        <Link
          key={href}
          href={href}
          className="s-nav__item"
          aria-current={href === current ? 'page' : undefined}
        >
          <span className={raised ? 's-nav__raised' : 's-nav__icon'}>{icon}</span>
          {label}
        </Link>
      ))}
      {currentIndex >= 0 && (
        <span
          className="s-nav__indicator"
          style={{
            width: `calc((100% - 16px) / ${String(items.length)})`,
            transform: `translateX(${String(currentIndex * 100)}%)`,
          }}
          aria-hidden
        />
      )}
    </nav>
  );
}
