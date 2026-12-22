import type { Metadata } from 'next';
import { AccountPage } from '../../../components/account-page.tsx';
import { CodeForm } from './code-form.tsx';

export const metadata: Metadata = { title: 'Enter your code' };

export default function Page() {
  return (
    <AccountPage
      headline="One more step keeps student work safe."
      line="The code changes every 30 seconds and works without a connection."
    >
      <CodeForm />
    </AccountPage>
  );
}
