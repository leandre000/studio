import type { Metadata } from 'next';
import { TeachingFiles } from './files.tsx';

export const metadata: Metadata = { title: 'Teaching files' };

export default function Page() {
  return <TeachingFiles />;
}
