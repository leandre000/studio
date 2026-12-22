import type { Metadata } from 'next';
import { AccountPage } from '../../../components/account-page.tsx';
import { NewPasswordForm } from './new-password-form.tsx';

export const metadata: Metadata = { title: 'Choose a new password' };

export default function Page() {
  return (
    <AccountPage>
      <NewPasswordForm />
    </AccountPage>
  );
}
