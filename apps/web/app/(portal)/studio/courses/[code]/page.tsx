import { COURSE_CODES } from '@studio/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { slugOf } from '../../../../../lib/courses.ts';
import { Course } from './course.tsx';

interface Props {
  params: Promise<{ code: string }>;
}

const codeOf = async ({ params }: Props) => {
  const { code } = await params;
  return COURSE_CODES.find((known) => slugOf(known) === code);
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await codeOf(props)) ?? 'Not found' };
}

export default async function Page(props: Props) {
  const code = await codeOf(props);
  if (!code) notFound();
  return <Course code={code} />;
}
