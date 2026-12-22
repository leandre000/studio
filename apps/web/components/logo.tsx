export function Logo({ name = 'RCIL' }: { name?: string }) {
  return (
    <div className="flex items-center gap-3">
      <svg aria-hidden width="44" height="44" viewBox="0 0 40 40" fill="none">
        <rect width="40" height="40" rx="12" fill="var(--blue-500)" />
        <g stroke="var(--ink-900)" strokeLinecap="round">
          <path d="M6 28c5-9 9-9 14-3s9 5 14-4" strokeWidth="3" />
          <path d="M9 33c4-4 7-4 11-1s7 2 11-2" strokeWidth="2.4" opacity=".6" />
        </g>
        <circle cx="27" cy="11" r="3.4" fill="var(--ink-900)" />
      </svg>
      <p className="text-base leading-5 font-bold">
        Learning Studio
        <span className="text-muted block text-xs leading-4 font-semibold">{name}</span>
      </p>
    </div>
  );
}
