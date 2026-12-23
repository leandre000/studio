import type { Metadata } from 'next';
import { PeerDraft } from './peer-draft.tsx';

export const metadata: Metadata = { title: "A classmate's draft" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  return <PeerDraft id={(await params).id} />;
}
