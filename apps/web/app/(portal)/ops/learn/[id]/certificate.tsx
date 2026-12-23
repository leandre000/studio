import { Button } from '@studio/ui';
import { Award } from 'lucide-react';
import { useChange } from '../../../../../components/use-change.ts';
import { downloadCertificate } from '../../../../../lib/learning.ts';

const nothing = () => undefined;

/** For this person alone. Nobody hears that they took one (FR-SLS-008). */
export function Certificate({ id, title }: { id: string; title: string }) {
  const { pending, run } = useChange(nothing);
  return (
    <Button
      loading={pending}
      icon={<Award size={20} strokeWidth={1.75} aria-hidden />}
      onClick={() => {
        run(() => downloadCertificate(id, title));
      }}
    >
      Download your certificate
    </Button>
  );
}
