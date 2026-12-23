import type { Metadata } from 'next';
import { LearningSpace } from './space.tsx';

export const metadata: Metadata = { title: 'Learning Space' };

export default function Page() {
  return <LearningSpace />;
}
