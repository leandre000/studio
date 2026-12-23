import './paper.css';
import { BadgeCheck, CircleCheck } from 'lucide-react';
import { wholeDay, type PaperView, type StampedEvidence } from '../lib/publishing.ts';

const stampOf = ({ verifiedBy, verifiedAt }: StampedEvidence): string =>
  [verifiedBy, verifiedAt && wholeDay(verifiedAt)].filter(Boolean).join(', ');

/** Who checked a piece of work, when, and what it shows (FR-PUB-006). */
export function EvidenceStamp({ evidence }: { evidence: StampedEvidence }) {
  const { outcomes } = evidence;
  return (
    <span className="s-small s-muted block">
      Verified by RCIL{stampOf(evidence) && `: ${stampOf(evidence)}`}.
      {outcomes.length > 0 &&
        ` ${outcomes.map(({ code, title }) => `${code} ${title}`).join('; ')}`}
    </span>
  );
}

export function VerifiedBadge() {
  return (
    <span className="s-badge s-badge--verified shrink-0">
      <BadgeCheck size={16} strokeWidth={1.75} aria-hidden />
      Verified by RCIL
    </span>
  );
}

/** What was sent in, set like a printed paper. The API cleaned the text of every section. */
export function Paper({
  paper,
  byline,
  isPage,
}: {
  paper: PaperView;
  byline: string;
  /** The paper is the whole page, so its title is the title of the page. */
  isPage?: boolean;
}) {
  const Title = isPage ? 'h1' : 'h2';
  return (
    <article data-theme="light" className="paper">
      <Title className="paper__title">{paper.title}</Title>
      <p>
        <strong>{paper.author}</strong>
        {byline}
      </p>
      {paper.parts.map((part) => (
        <section key={part.title}>
          <h2>{part.title}</h2>
          {part.sections.map(({ title, html }, index) => (
            // Two sections of a part can have the same title. Their order never changes.
            <div key={index}>
              <h3>{title}</h3>
              <div dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          ))}
        </section>
      ))}
      {paper.references.length > 0 && (
        <section>
          <h2>References</h2>
          <ol className="paper__references">
            {paper.references.map(({ before, title, after, url }, index) => (
              <li key={index} id={`source-${index + 1}`}>
                {before}
                <em>{title}</em>
                {after}{' '}
                {url && (
                  <a href={url} rel="noreferrer nofollow">
                    {url}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      {paper.evidence.length > 0 && (
        <section className="paper__evidence">
          <h2>Evidence behind it</h2>
          <ol>
            {paper.evidence.map((evidence, index) => (
              <li key={index} id={`evidence-${index + 1}`}>
                <CircleCheck
                  size={20}
                  strokeWidth={1.75}
                  aria-hidden
                  className="text-ok shrink-0"
                />
                <div className="min-w-0">
                  <strong>
                    <span className="sr-only">Evidence {index + 1}: </span>
                    {evidence.title}
                  </strong>
                  <EvidenceStamp evidence={evidence} />
                  {evidence.pictureUrl && <img src={evidence.pictureUrl} alt={evidence.title} />}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
