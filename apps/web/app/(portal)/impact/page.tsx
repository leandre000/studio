import type { Metadata } from 'next';
import { ImpactPage } from './impact.tsx';

export const metadata: Metadata = { title: 'Impact' };

export default function Page() {
  return <ImpactPage />;
}
