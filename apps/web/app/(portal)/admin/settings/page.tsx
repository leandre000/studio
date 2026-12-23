import type { Metadata } from 'next';
import { StudioSettingsPage } from './studio-settings.tsx';

export const metadata: Metadata = { title: 'Studio settings' };

export default function Page() {
  return <StudioSettingsPage />;
}
