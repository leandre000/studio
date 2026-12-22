import Link from 'next/link';
import { Logo } from '../components/logo.tsx';

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-[480px] flex-col items-start gap-6 px-5 py-14">
      <Logo />
      <h1 className="s-h1">We could not find that page</h1>
      <p className="s-muted">The address may be wrong, or the page may have moved.</p>
      <Link href="/" className="s-btn s-btn--primary">
        Open the studio
      </Link>
    </main>
  );
}
