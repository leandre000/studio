import type { CommentState, CourseCode } from '@studio/shared';
import { callApi } from './api.ts';
import type { Message } from './review.ts';

/** The words somebody chose, and those just before them. No words: the whole section. */
export interface QuotedWords {
  quote: string;
  quoteBefore: string;
}

export interface TextThread extends QuotedWords {
  id: string;
  sectionId: string;
  state: CommentState;
  messages: Message[];
}

export interface StudentWorkbooks {
  enrollmentId: string;
  fullName: string;
  courseCode: CourseCode;
  courseTitle: string;
  workbooks: {
    id: string;
    title: string;
    wordCount: number;
    wordTarget: number | null;
    updatedAt: string;
    toCheck: number;
  }[];
}

/** Wide enough for the comments to stand beside the text (`.comments-beside`). */
export const isBesideText = () => matchMedia('(min-width: 1280px)').matches;

export const MOST_QUOTED = 1_000;
const MOST_BEFORE = 60;

export const getStudents = () =>
  callApi<{ students: StudentWorkbooks[] }>('GET', '/students/workbooks');

export const getComments = (workbookId: string) =>
  callApi<{ mayComment: boolean; threads: TextThread[] }>(
    'GET',
    `/workbooks/${workbookId}/comments`,
  );

export const addComment = (
  workbookId: string,
  comment: QuotedWords & { sectionId: string; body: string },
): Promise<{ id: string }> => callApi('POST', `/workbooks/${workbookId}/comments`, comment);

export const replyToComment = (id: string, body: string): Promise<void> =>
  callApi('POST', `/workbook-comments/${id}/replies`, { body });

export const setCommentState = (id: string, state: CommentState): Promise<void> =>
  callApi('PATCH', `/workbook-comments/${id}`, { state });

/** What to send along with a comment on these words, from where they start to where they end. */
export const quoteAt = (text: string, from: number, to: number): QuotedWords => ({
  quote: text.slice(from, to),
  quoteBefore: text.slice(Math.max(0, from - MOST_BEFORE), from),
});

const sharedEnd = (one: string, other: string): number => {
  let length = 0;
  while (
    length < one.length &&
    length < other.length &&
    one.at(-1 - length) === other.at(-1 - length)
  ) {
    length++;
  }
  return length;
};

/**
 * Where the words are now, after the student went on writing. If they are there more than once,
 * the ones with the most of the same text before them. `undefined` once they are gone.
 */
export function findQuote(text: string, { quote, quoteBefore }: QuotedWords): number | undefined {
  if (quote === '') return undefined;
  let best: { at: number; shared: number } | undefined;
  for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + 1)) {
    const shared = sharedEnd(text.slice(Math.max(0, at - MOST_BEFORE), at), quoteBefore);
    if (!best || shared > best.shared) best = { at, shared };
  }
  return best?.at;
}
