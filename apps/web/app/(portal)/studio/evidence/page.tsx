import type { Metadata } from 'next';
import { EvidenceBoard } from './board.tsx';

export const metadata: Metadata = { title: 'Evidence' };

export default function Page() {
  return <EvidenceBoard />;
}
