import Link from 'next/link';

/** Inside a portal, which has the menu and the frame of the page already. */
export default function NotFoundInPortal() {
  return (
    <div className="mx-auto flex max-w-[480px] flex-col items-start gap-6 px-5 py-14">
      <h1 className="s-h1">We could not find that page</h1>
      <p className="s-muted">The address may be wrong, or the page may have moved.</p>
      <Link href="/" className="s-btn s-btn--primary">
        Open the studio
      </Link>
    </div>
  );
}
