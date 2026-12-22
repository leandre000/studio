import type { Metadata } from 'next';
import { AccountPage } from '../../../components/account-page.tsx';
import { InvitationForm } from './invitation-form.tsx';

export const metadata: Metadata = { title: 'Your invitation' };

export default function Page() {
  return (
    <AccountPage>
      <InvitationForm />
    </AccountPage>
  );
}
