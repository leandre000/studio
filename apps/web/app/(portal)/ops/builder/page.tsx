import type { Metadata } from 'next';
import { Courses } from './courses.tsx';

export const metadata: Metadata = { title: 'Courses and rubrics' };

export default function Page() {
  return <Courses />;
}
