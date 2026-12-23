import type { Metadata } from 'next';
import { preload } from 'react-dom';
import { StudentHome } from './student-home.tsx';

export const metadata: Metadata = { title: 'Home' };

export default function Page() {
  // As the layout does for the session: by the time the page can show them, they are there.
  preload('/api/v1/me/dashboard', { as: 'fetch', crossOrigin: 'anonymous' });
  preload('/api/v1/me/engagement', { as: 'fetch', crossOrigin: 'anonymous' });
  return <StudentHome />;
}
