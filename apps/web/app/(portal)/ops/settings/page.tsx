import type { Metadata } from 'next';
import { Settings } from '../../../../components/settings/settings.tsx';

export const metadata: Metadata = { title: 'You' };

export default function Page() {
  return <Settings />;
}
