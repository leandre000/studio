import { Button, Switch } from '@studio/ui';
import { CopyLink } from '../../../../components/copy-link.tsx';
import { LaterLink } from '../../../../components/later-link.tsx';
import { useChange } from '../../../../components/use-change.ts';
import {
  closePortfolio,
  sharePortfolio,
  showEvidence,
  supports,
  type MyPortfolio,
} from '../../../../lib/publishing.ts';

/** The page that others open. Only what the student switched on is there (FR-PUB-004). */
export function PublicPart({
  portfolio,
  onChanged,
}: {
  portfolio: MyPortfolio;
  onChanged: () => void;
}) {
  const { pending, run } = useChange(onChanged);
  const { path, courses, papers } = portfolio;
  const evidence = courses.flatMap((course) => course.evidence);
  const shownPapers = papers.filter(({ visibility }) => visibility === 'portfolio').length;
  return (
    <section aria-labelledby="public" className="s-card flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-1">
        <h2 id="public" className="s-h3">
          Your public page
        </h2>
        <p className="s-muted">
          {path
            ? 'Anyone with this link sees your name and the work you chose, and nothing else.'
            : 'One page with your name and the work you choose to show. It exists only once you make a link.'}
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        {path ? (
          <>
            <CopyLink path={path} about="your public page" />
            <LaterLink href={path} className="s-btn s-btn--secondary">
              See your page
            </LaterLink>
            <Button
              variant="ghost"
              loading={pending}
              onClick={() => {
                run(closePortfolio);
              }}
            >
              Close the page
            </Button>
          </>
        ) : (
          <Button
            loading={pending}
            onClick={() => {
              run(sharePortfolio);
            }}
          >
            Make a link
          </Button>
        )}
      </div>
      {evidence.length > 0 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-1 font-bold">Verified evidence to show there</legend>
          <p className="s-small s-muted">
            Turning one on means that everyone with the link can see its picture, its title and who
            verified it.
          </p>
          {evidence.map(({ id, title, outcomes, isShown }) => (
            <Switch
              key={id}
              label={title}
              hint={supports(outcomes)}
              checked={isShown}
              onCheckedChange={(wanted) => {
                run(() => showEvidence(id, wanted));
              }}
            />
          ))}
        </fieldset>
      )}
      {path && shownPapers === 0 && evidence.every(({ isShown }) => !isShown) && (
        <p className="rounded-2xl bg-(--disc) p-4">
          Your page only has your name on it so far. Turn on some evidence, or publish a paper for
          everyone who sees your portfolio.
        </p>
      )}
    </section>
  );
}
