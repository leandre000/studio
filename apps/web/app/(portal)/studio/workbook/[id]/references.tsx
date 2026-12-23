import { referenceOf, referencesIn, type Source } from '@studio/shared';
import { FormError } from '../../../../../components/form-parts.tsx';
import { useLoaded } from '../../../../../lib/hooks.ts';
import { getSources } from '../../../../../lib/sources.ts';

/** Made from the citations in all sections (FR-WBK-008). */
export function References({ texts }: { texts: string[] }) {
  const { data, error } = useLoaded(getSources, '');
  const cited = data && referencesIn(texts, data);
  return (
    <article className="flex min-w-0 flex-1 flex-col px-5 pt-6 pb-3 md:px-10">
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
        <h1 className="s-h1">References</h1>
        <p className="s-muted">This list makes itself from what you cite.</p>
        <FormError>{error?.message}</FormError>
        {cited?.length === 0 && (
          <p>Nothing is cited yet. While you write, press “Cite a source” below your text.</p>
        )}
        <ul className="flex flex-col gap-4">
          {cited?.map((source) => (
            <li key={source.id}>
              <Reference source={source} />
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function Reference({ source }: { source: Source }) {
  const { before, title, after, url } = referenceOf(source);
  return (
    <p className="min-w-0 break-words">
      {before}
      <em>{title}</em>
      {after}
      {url && (
        <>
          {' '}
          <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="link">
            {url}
          </a>
        </>
      )}
    </p>
  );
}
