import { Extension, type Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  findQuote,
  MOST_QUOTED,
  quoteAt,
  type QuotedWords,
  type TextThread,
} from '../../../../../lib/comments.ts';

interface Marked {
  threads: readonly TextThread[];
  openId: string | undefined;
}

const KEY = new PluginKey<DecorationSet>('comments');

/** The words of a text, and where in the document each letter is. */
function lettersOf(doc: Node): { text: string; places: number[] } {
  let text = '';
  const places: number[] = [];
  const add = (letters: string, placeOf: (index: number) => number) => {
    for (let index = 0; index < letters.length; index++) places.push(placeOf(index));
    text += letters;
  };
  doc.descendants((node, position) => {
    if (node.isTextblock && text !== '') add('\n', () => position);
    if (node.isText) add(node.text ?? '', (index) => position + index);
    else if (node.isLeaf && node.isInline) {
      // A citation counts as the words it shows.
      add(typeof node.attrs['label'] === 'string' ? node.attrs['label'] : ' ', () => position);
    }
  });
  return { text, places };
}

function decorationsFor(doc: Node, { threads, openId }: Marked): DecorationSet {
  const { text, places } = lettersOf(doc);
  const found = threads.flatMap((thread) => {
    const at = findQuote(text, thread);
    const from = at === undefined ? undefined : places[at];
    const last = at === undefined ? undefined : places[at + thread.quote.length - 1];
    if (from === undefined || last === undefined) return [];
    const style = thread.id === openId ? 'comment-mark comment-mark--open' : 'comment-mark';
    return [Decoration.inline(from, last + 1, { class: style, 'data-comment': thread.id })];
  });
  return DecorationSet.create(doc, found);
}

/** Marks the words that were commented on. They are not part of the text, and never saved. */
export const CommentMarks = Extension.create({
  name: 'commentMarks',
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key: KEY,
      state: {
        init: () => DecorationSet.empty,
        apply: (change, before) => {
          const marked = change.getMeta(KEY) as Marked | undefined;
          return marked
            ? decorationsFor(change.doc, marked)
            : before.map(change.mapping, change.doc);
        },
      },
      props: { decorations: (state) => KEY.getState(state) },
    }),
  ],
});

export function markComments(editor: Editor, marked: Marked): void {
  editor.view.dispatch(editor.state.tr.setMeta(KEY, marked).setMeta('addToHistory', false));
}

/** The words that are selected now, or nothing. */
export function selectedQuote(editor: Editor): QuotedWords | undefined {
  const { from, to } = editor.state.selection;
  const { text, places } = lettersOf(editor.state.doc);
  let start = places.findIndex((place) => place >= from);
  if (start === -1) return undefined;
  let end = places.findIndex((place) => place >= to);
  if (end === -1) end = places.length;
  while (start < end && /\s/.test(text.charAt(start))) start++;
  while (end > start && /\s/.test(text.charAt(end - 1))) end--;
  if (end === start) return undefined;
  return quoteAt(text, start, Math.min(end, start + MOST_QUOTED));
}
