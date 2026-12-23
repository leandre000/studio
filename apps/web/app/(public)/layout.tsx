import type { ReactNode } from 'react';

/** Pages for anybody with the link. They look the same for everybody, like something printed. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="light" className="min-h-dvh">
      {children}
    </div>
  );
}
