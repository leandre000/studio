import { Node, type Editor } from '@tiptap/core';
import { citationOf, isPicture, type Source } from '@studio/shared';
import { captionOf, getBoardSoon } from '../../../../../lib/evidence.ts';

const ID = '[0-9a-f-]{36}';
const CITATION = new RegExp(`^\\[([^\\]\\n]*)\\]\\(cite:(${ID})\\)`);
const EVIDENCE = new RegExp(`^!\\[([^\\]\\n]*)\\]\\(evidence:(${ID})\\)[ \\t]*(?:\\n+|$)`);

/** Markdown would read these as the end of the text. */
const plain = (text: string) => text.replaceAll(/[[\]\\\n]/g, '');
const textAttribute = (node: { attrs?: Record<string, unknown> | undefined }, name: string) => {
  const value = node.attrs?.[name];
  return typeof value === 'string' ? value : '';
};

/** "(Uwase, 2024)" in the text. In Markdown: `[(Uwase, 2024)](cite:<id>)`. */
export const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({
    id: { parseHTML: (element: HTMLElement) => element.dataset['cite'] },
    label: { parseHTML: (element: HTMLElement) => element.textContent },
  }),
  parseHTML: () => [{ tag: 'span[data-cite]' }],
  renderHTML: ({ node }) => [
    'span',
    { 'data-cite': textAttribute(node, 'id'), class: 'citation' },
    textAttribute(node, 'label'),
  ],
  renderText: ({ node }) => textAttribute(node, 'label'),
  markdownTokenizer: {
    name: 'citation',
    level: 'inline',
    start: '[',
    tokenize: (text) => {
      const [raw, label, id] = CITATION.exec(text) ?? [];
      return raw ? { type: 'citation', raw, label, id } : undefined;
    },
  },
  parseMarkdown: (token) => ({
    type: 'citation',
    attrs: { id: String(token['id']), label: String(token['label']) },
  }),
  renderMarkdown: (node) =>
    `[${plain(textAttribute(node, 'label'))}](cite:${textAttribute(node, 'id')})`,
});

/** After a source was corrected, its citations say so too. */
export function refreshCitations(editor: Editor, sources: Source[]): void {
  const labels = new Map(sources.map((source) => [source.id, plain(citationOf(source))]));
  const change = editor.state.tr;
  editor.state.doc.descendants((node, position) => {
    if (node.type.name !== 'citation') return;
    const label = labels.get(textAttribute(node, 'id'));
    if (label !== undefined && label !== textAttribute(node, 'label')) {
      change.setNodeAttribute(position, 'label', label);
    }
  });
  if (change.docChanged) editor.view.dispatch(change);
}

const paragraph = (text: string, className: string) => {
  const element = document.createElement('p');
  element.className = className;
  element.textContent = text;
  return element;
};

/** A photo, or a card for any other file. In Markdown: `![Title](evidence:<id>)`. */
export const EvidenceBlock = Node.create<{ showsPictures: boolean; isMine: boolean }>({
  name: 'evidence',
  group: 'block',
  atom: true,
  draggable: true,
  addOptions: () => ({ showsPictures: true, isMine: true }),
  addAttributes: () => ({
    id: { parseHTML: (element: HTMLElement) => element.dataset['evidence'] },
    title: { parseHTML: (element: HTMLElement) => element.textContent },
  }),
  parseHTML: () => [{ tag: 'div[data-evidence]' }],
  renderHTML: ({ node }) => [
    'div',
    { 'data-evidence': textAttribute(node, 'id') },
    textAttribute(node, 'title'),
  ],
  // The words of a caption are not the student's text.
  renderText: () => '',
  markdownTokenizer: {
    name: 'evidence',
    level: 'block',
    start: '![',
    tokenize: (text) => {
      const [raw, title, id] = EVIDENCE.exec(text) ?? [];
      return raw ? { type: 'evidence', raw, title, id } : undefined;
    },
  },
  parseMarkdown: (token) => ({
    type: 'evidence',
    attrs: { id: String(token['id']), title: String(token['title']) },
  }),
  renderMarkdown: (node) =>
    `![${plain(textAttribute(node, 'title'))}](evidence:${textAttribute(node, 'id')})`,
  addNodeView() {
    return ({ node }) => {
      const id = textAttribute(node, 'id');
      const dom = document.createElement('div');
      dom.className = 's-card s-card--flat writing-evidence';
      dom.contentEditable = 'false';
      const title = paragraph(textAttribute(node, 'title'), 'font-bold');
      const caption = paragraph('From your Evidence Board', 's-small s-muted');
      dom.append(title, caption);
      if (!this.options.isMine) {
        caption.textContent = 'From the Evidence Board of the student';
        return { dom, ignoreMutation: () => true };
      }
      getBoardSoon()
        .then(({ artifacts }) => {
          const evidence = artifacts.find((one) => one.id === id);
          if (!evidence) {
            caption.textContent = 'No longer on your Evidence Board';
            return;
          }
          title.textContent = evidence.title;
          caption.textContent = captionOf(evidence);
          if (!this.options.showsPictures || !evidence.pictureUrl) return;
          if (!isPicture(evidence.current.fileType)) return;
          const picture = document.createElement('img');
          picture.src = evidence.pictureUrl;
          // The title below it says what it is.
          picture.alt = '';
          dom.prepend(picture);
        })
        // Without a connection, the title is enough to go on writing.
        .catch(() => undefined);
      return { dom, ignoreMutation: () => true };
    };
  },
});
