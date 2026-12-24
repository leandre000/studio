import type { Metadata } from 'next';
import { Practice } from './practice.tsx';

export const metadata: Metadata = { title: 'Practice queue' };

export default function Page() {
  return <Practice />;
}
