/** Something a student cites (FR-WBK-008). */
export interface Source {
  id: string;
  /** As in a bibliography: "Uwase, A.", or the whole name of an organisation. */
  authors: string[];
  year: number | null;
  title: string;
  /** A journal, a publisher or a website. */
  publishedIn: string;
  url: string | null;
}

const familyName = (author: string) => author.split(',', 1)[0]?.trim() ?? author;

/** What stands in the text, such as "(Uwase & Habimana, 2024)". */
export function citationOf({ authors, year }: Pick<Source, 'authors' | 'year'>): string {
  const [first = '', second] = authors.map(familyName);
  const names =
    second === undefined
      ? first
      : authors.length === 2
        ? `${first} & ${second}`
        : `${first} et al.`;
  return `(${names}, ${year ?? 'n.d.'})`;
}

const withStop = (text: string) => (/[.?!]$/.test(text) ? text : `${text}.`);

/** What stands in the list of references, in parts, as only the title is in italics. */
export function referenceOf({ authors, year, title, publishedIn, url }: Source) {
  const last = authors.at(-1) ?? '';
  const names = authors.length > 1 ? `${authors.slice(0, -1).join(', ')}, & ${last}` : last;
  return {
    before: `${withStop(names)} (${year ?? 'n.d.'}). `,
    title: withStop(title),
    after: publishedIn ? ` ${withStop(publishedIn)}` : '',
    url,
  };
}

const CITED = /\]\(cite:([0-9a-f-]{36})\)/g;

/** The sources that these texts cite, by author and then year. */
export function referencesIn(texts: string[], sources: Source[]): Source[] {
  const cited = new Set(texts.flatMap((text) => [...text.matchAll(CITED)].map(([, id]) => id)));
  return sources
    .filter(({ id }) => cited.has(id))
    .toSorted(
      (a, b) =>
        a.authors.join().localeCompare(b.authors.join(), 'en') ||
        (a.year ?? Infinity) - (b.year ?? Infinity) ||
        a.title.localeCompare(b.title, 'en'),
    );
}
