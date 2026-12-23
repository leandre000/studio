import type { Metadata } from 'next';
import { HostConsole } from './console.tsx';

export const metadata: Metadata = { title: 'Live session' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <HostConsole id={(await params).id} />;
}
