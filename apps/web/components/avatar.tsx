export function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => word?.[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full bg-(--blue-300) font-extrabold text-(--ink-900) ${
        large ? 'size-16 text-2xl' : 'size-8 text-xs'
      }`}
    >
      {initials}
    </span>
  );
}
