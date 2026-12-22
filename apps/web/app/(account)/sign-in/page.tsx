import type { Metadata } from 'next';
import { AccountPage } from '../../../components/account-page.tsx';
import { SignInForm } from './sign-in-form.tsx';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <AccountPage>
      <SignInForm />
    </AccountPage>
  );
}
