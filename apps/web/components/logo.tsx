import { LOGO } from '@studio/shared';

/** The letters of RCIL's logo, in the colours that can be read on the theme. */
function LogoLetters({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${LOGO.width} ${LOGO.height}`}
      className={`shrink-0 text-(--logo) ${className}`}
    >
      <path fill="currentColor" d={LOGO.letters} />
      <path fill="var(--rcil-green)" d={LOGO.c} />
    </svg>
  );
}

/** The whole logo, with RCIL's long name. Only where the small letters can be read. */
export function FullLogo({ className = '' }: { className?: string }) {
  return (
    <svg
      role="img"
      aria-label="RCIL, Research Companionship and Intelligence Lab"
      className={`text-(--logo) ${className}`}
    >
      <use href="/logo.svg#full" />
    </svg>
  );
}

export function Logo({ name }: { name?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoLetters className="h-[18px] w-[60px]" />
      <p className="logo-words whitespace-nowrap text-base leading-5 font-bold">
        <span className="sr-only">RCIL </span>
        Learning Studio
        {name && <span className="text-muted s-small block">{name}</span>}
      </p>
    </div>
  );
}
