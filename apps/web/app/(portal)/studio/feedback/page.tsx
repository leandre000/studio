import type { Metadata } from 'next';
import { FeedbackPage } from './feedback.tsx';

export const metadata: Metadata = { title: 'Feedback' };

export default function Page() {
  return <FeedbackPage />;
}
