import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

/** Everything the editor can make, and nothing else. Images come with the Evidence Board. */
const ALLOWED: sanitizeHtml.IOptions = {
  allowedTags: [
    ...['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'strong', 'em', 'del', 'sup', 'sub', 'a'],
    ...['ul', 'ol', 'li', 'blockquote', 'code', 'pre'],
    ...['table', 'thead', 'tbody', 'tr', 'th', 'td'],
  ],
  allowedAttributes: { a: ['href', 'rel'], ol: ['start'], th: ['align'], td: ['align'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, { href }) => ({
      tagName,
      attribs: { ...(href !== undefined && { href }), rel: 'noopener noreferrer nofollow' },
    }),
  },
};

/** Turns what a student wrote into HTML that is safe to show to anyone (FR-WBK-012). */
export const safeHtml = (markdown: string): string =>
  sanitizeHtml(marked.parse(markdown, { async: false, gfm: true }), ALLOWED);

/** The words alone, with a space where one block ends and the next begins. */
export const textOf = (html: string): string =>
  sanitizeHtml(html.replaceAll(/<(?:\/(?:p|h\d|li|th|td|pre|blockquote)|br)\b/g, ' $&'), {
    allowedTags: [],
    allowedAttributes: {},
  })
    // The only characters it writes as codes.
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
