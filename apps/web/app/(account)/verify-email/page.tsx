import type { Metadata } from 'next';
import { AccountPage } from '../../../components/account-page.tsx';
import { VerifyEmail } from './verify-email.tsx';

export const metadata: Metadata = { title: 'Confirm your email' };

export default function Page() {
  return (
    <AccountPage>
      <VerifyEmail />
    </AccountPage>
  );
}
