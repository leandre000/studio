import type { Metadata } from 'next';
import { AnalyticsPage } from './analytics.tsx';

export const metadata: Metadata = { title: 'Analytics' };

export default function Page() {
  return <AnalyticsPage />;
}
