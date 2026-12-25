import { LOGO } from '@studio/shared';

/** The letters of RCIL's logo, in its own colours. */
function LogoLetters() {
  return (
    <svg aria-hidden viewBox={`0 0 ${LOGO.width} ${LOGO.height}`} className="logo-plate__letters">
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
      className={className}
    >
      <use href="/logo.svg#full" />
    </svg>
  );
}

/** For the first thing somebody sees: the whole logo, as large as the screen allows. */
export function WelcomeLogo() {
  return (
    <span className="logo-plate logo-plate--welcome">
      <FullLogo className="aspect-[539/126] w-full" />
    </span>
  );
}

/** Above every page. In a rail, `name` says whose part of the studio it is. */
export function Logo({ name }: { name?: string }) {
  return (
    <div className={`flex gap-2.5 ${name ? 'flex-col items-start' : 'items-center'}`}>
      <span className="logo-plate">
        <LogoLetters />
      </span>
      <p className="logo-words whitespace-nowrap text-base leading-5 font-bold">
        <span className="sr-only">RCIL </span>
        Learning Studio
        {name && <span className="text-muted s-small block">{name}</span>}
      </p>
    </div>
  );
}
