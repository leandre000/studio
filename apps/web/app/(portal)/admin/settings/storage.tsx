import { ProgressBar } from '@studio/ui';
import { TriangleAlert } from 'lucide-react';
import { useLoaded } from '../../../../lib/hooks.ts';
import { sizeText } from '../../../../lib/resources.ts';
import { getStorage } from '../../../../lib/settings.ts';

const NEARLY_FULL = 0.8;
const files = (count: number) => (count === 1 ? '1 file' : `${count.toLocaleString('en')} files`);

/** How much room is left, so that nobody finds out from a student whose photo does not go in. */
export function Storage({ studioMb }: { studioMb: number }) {
  const { data, error } = useLoaded(getStorage, '');
  if (!data) {
    return <p className="s-muted">{error ? 'Cannot be read right now.' : 'Counting files'}</p>;
  }
  const { evidence, teaching, databaseBytes, largest } = data;
  const limit = studioMb * 1024 * 1024;
  const used = evidence.bytes + teaching.bytes;
  const words = `${sizeText(used)} of ${sizeText(limit)} used`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="font-bold">{words}</p>
        <ProgressBar label="Room used by files" value={used} max={limit} valueText={words} />
      </div>
      {used >= limit * NEARLY_FULL && (
        <p className="flex items-start gap-3 rounded-2xl bg-(--disc) p-4" role="status">
          <TriangleAlert size={20} strokeWidth={1.75} aria-hidden className="mt-0.5 shrink-0" />
          Nearly full. New files are refused once it is. Ask the people below to remove what they do
          not need, or get a larger storage plan.
        </p>
      )}
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
        <dt>Students, {files(evidence.files)}</dt>
        <dd>{sizeText(evidence.bytes)}</dd>
        <dt>Teaching, {files(teaching.files)}</dt>
        <dd>{sizeText(teaching.bytes)}</dd>
        <dt>Texts and people, in the database</dt>
        <dd>{sizeText(databaseBytes)}</dd>
      </dl>
      {largest.length > 0 && (
        <section aria-label="Most room">
          <h3 className="pb-2 font-bold">Most room</h3>
          <ul className="flex flex-col gap-2">
            {largest.map(({ id, name, bytes, files: count }) => (
              <li key={id} className="flex justify-between gap-4">
                <span className="min-w-0 break-words">
                  {name}, {files(count)}
                </span>
                <span>{sizeText(bytes)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="s-muted">
        Removed files are kept for 30 days, then deleted. Uploads that never finished go after a
        day.
      </p>
    </div>
  );
}
