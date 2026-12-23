import type { Metadata } from 'next';
import { AccountPage } from '../../components/account-page.tsx';
import { CodeForm } from './code-form.tsx';

export const metadata: Metadata = { title: 'Class screen' };

export default function Page() {
  return (
    <AccountPage headline="The class, on one screen." line="Slides, exercises and shared answers.">
      <CodeForm />
    </AccountPage>
  );
}
