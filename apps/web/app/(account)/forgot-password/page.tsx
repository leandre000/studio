import type { Metadata } from 'next';
import { AccountPage } from '../../../components/account-page.tsx';
import { ForgotPasswordForm } from './forgot-password-form.tsx';

export const metadata: Metadata = { title: 'Reset your password' };

export default function Page() {
  return (
    <AccountPage>
      <ForgotPasswordForm />
    </AccountPage>
  );
}
