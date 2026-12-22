import type { Metadata } from 'next';
import { preload } from 'react-dom';
import { Workbook } from './workbook.tsx';

export const metadata: Metadata = { title: 'Write' };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  // Like the session in the portal layout: asked for while the scripts still load.
  preload(`/api/v1/workbooks/${id}`, { as: 'fetch', crossOrigin: 'anonymous' });
  return <Workbook id={id} />;
}
