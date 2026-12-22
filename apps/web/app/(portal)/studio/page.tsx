import type { Metadata } from 'next';
import { StudentHome } from './student-home.tsx';

export const metadata: Metadata = { title: 'Home' };

export default function Page() {
  return <StudentHome />;
}
