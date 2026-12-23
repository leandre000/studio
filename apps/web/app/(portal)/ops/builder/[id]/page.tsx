import type { Metadata } from 'next';
import { Builder } from './builder.tsx';

export const metadata: Metadata = { title: 'Course builder' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <Builder id={(await params).id} />;
}
