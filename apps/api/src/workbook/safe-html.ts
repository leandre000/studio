import { fromHtml } from 'hast-util-from-html';
import { sanitize, type Schema } from 'hast-util-sanitize';
import { toHtml } from 'hast-util-to-html';
import { toString } from 'hast-util-to-string';
import { Marked } from 'marked';

/** Everything the editor can make, and nothing else. */
const ALLOWED: Schema = {
  tagNames: [
    ...['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'strong', 'em', 'del', 'sup', 'sub', 'a'],
    ...['ul', 'ol', 'li', 'blockquote', 'code', 'pre'],
    ...['table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ],
  attributes: {
    // Only whole addresses, so `//elsewhere.example` does not pass either. The last two are ours:
    // `cite:` and the ID of a source, and `evidence:` and that of a piece of evidence.
    a: [['href', /^(?:https?:\/\/|mailto:|(?:cite|evidence):[0-9a-f-]{36}$)/i]],
    ol: ['start'],
    th: ['align'],
    td: ['align'],
  },
  // Without this, a list of its own also applies. Ours is stricter.
  protocols: {},
  required: { a: { rel: 'noopener noreferrer nofollow' } },
  // Taken out with what is in them. Of any other tag, the text stays.
  strip: ['script', 'style', 'svg', 'math', 'iframe', 'noscript', 'textarea', 'select', 'title'],
};

/** Evidence stands in the text like a picture. No picture loads from here, so it is a mark. */
const markdownReader = new Marked({
  gfm: true,
  renderer: {
    image: ({ href }) => (href.startsWith('evidence:') ? `<a href="${encodeURI(href)}"></a>` : ''),
  },
});

const parse = (html: string) => fromHtml(html, { fragment: true });

/** Turns what a student wrote into HTML that is safe to show to anyone (FR-WBK-012). */
export const safeHtml = (markdown: string): string =>
  toHtml(sanitize(parse(markdownReader.parse(markdown, { async: false })), ALLOWED));

/** The words alone, with a space where one block ends and the next begins. */
export const textOf = (html: string): string =>
  toString(parse(html.replaceAll(/<(?:\/(?:p|h\d|li|th|td|pre|blockquote)|br)\b/g, ' $&')));
