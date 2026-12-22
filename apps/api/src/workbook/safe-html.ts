import { fromHtml } from 'hast-util-from-html';
import { sanitize, type Schema } from 'hast-util-sanitize';
import { toHtml } from 'hast-util-to-html';
import { toString } from 'hast-util-to-string';
import { marked } from 'marked';

/** Everything the editor can make, and nothing else. Images come with the Evidence Board. */
const ALLOWED: Schema = {
  tagNames: [
    ...['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'strong', 'em', 'del', 'sup', 'sub', 'a'],
    ...['ul', 'ol', 'li', 'blockquote', 'code', 'pre'],
    ...['table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ],
  attributes: {
    // Only whole addresses, so `//elsewhere.example` does not pass either.
    a: [['href', /^(?:https?:\/\/|mailto:)/i]],
    ol: ['start'],
    th: ['align'],
    td: ['align'],
  },
  required: { a: { rel: 'noopener noreferrer nofollow' } },
  // Taken out with what is in them. Of any other tag, the text stays.
  strip: ['script', 'style', 'svg', 'math', 'iframe', 'noscript', 'textarea', 'select', 'title'],
};

const parse = (html: string) => fromHtml(html, { fragment: true });

/** Turns what a student wrote into HTML that is safe to show to anyone (FR-WBK-012). */
export const safeHtml = (markdown: string): string =>
  toHtml(sanitize(parse(marked.parse(markdown, { async: false, gfm: true })), ALLOWED));

/** The words alone, with a space where one block ends and the next begins. */
export const textOf = (html: string): string =>
  toString(parse(html.replaceAll(/<(?:\/(?:p|h\d|li|th|td|pre|blockquote)|br)\b/g, ' $&')));
