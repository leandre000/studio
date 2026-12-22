import type { Metadata } from 'next';
import { AccountPage } from '../../../../components/account-page.tsx';
import { SetUp } from './set-up.tsx';

export const metadata: Metadata = { title: 'Set up two-step sign-in' };

export default function Page() {
  return (
    <AccountPage
      headline="One more step keeps student work safe."
      line="The code changes every 30 seconds and works without a connection."
    >
      <SetUp />
    </AccountPage>
  );
}
