'use client';

import { citationOf, type CourseCode } from '@studio/shared';
import { IconButton } from '@studio/ui';
import type { JSONContent, Editor as TipTap } from '@tiptap/core';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  BookMarked,
  Columns3,
  Heading2,
  Image,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Rows3,
  Table,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { usePortalSession } from '../../../../../components/portal-session.tsx';
import { forgetBoard } from '../../../../../lib/evidence.ts';
import { isBesideText, type QuotedWords, type TextThread } from '../../../../../lib/comments.ts';
import { getSources } from '../../../../../lib/sources.ts';
import { CommentMarks, markComments, selectedQuote } from './comment-marks.ts';
import { Citation, EvidenceBlock, refreshCitations } from './nodes.ts';

const EvidenceDialog = dynamic(async () => (await import('./evidence-dialog.tsx')).EvidenceDialog);
const SourceDialog = dynamic(async () => (await import('./source-dialog.tsx')).SourceDialog);

/** What a workbook can hold. The API takes out anything else. */
const EXTENSIONS = [
  // Markdown has no underline.
  StarterKit.configure({ underline: false, link: { openOnClick: false } }),
  TableKit.configure({ table: { resizable: false } }),
  Citation,
  CommentMarks,
  Markdown,
];

// The security policy blocks styles that a script adds, so they are in globals.css.
const SETTINGS = {
  contentType: 'markdown',
  injectCSS: false,
  immediatelyRender: false,
} as const;

const extensionsFor = (showsPictures: boolean, isMine = true) => [
  ...EXTENSIONS,
  EvidenceBlock.configure({ showsPictures, isMine }),
];

/** Blocks are apart, so that the last word of one and the first of the next stay two. */
const wordsIn = (editor: TipTap) => editor.getText({ blockSeparator: '\n' });

interface Tool {
  label: string;
  icon: LucideIcon;
  /** The name of the formatting it switches, to show whether it is on. */
  format?: string;
  run: (editor: TipTap) => void;
}

const TOOLS: Tool[] = [
  {
    label: 'Bold',
    icon: Bold,
    format: 'bold',
    run: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    label: 'Italic',
    icon: Italic,
    format: 'italic',
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    label: 'Heading',
    icon: Heading2,
    format: 'heading',
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: 'List',
    icon: List,
    format: 'bulletList',
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    label: 'Numbered list',
    icon: ListOrdered,
    format: 'orderedList',
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    label: 'Quote',
    icon: Quote,
    format: 'blockquote',
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
];

const ADD_TABLE: Tool = {
  label: 'Add a table',
  icon: Table,
  run: (editor) =>
    editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
};
const TABLE_TOOLS: Tool[] = [
  { label: 'Add a row', icon: Rows3, run: (editor) => editor.chain().focus().addRowAfter().run() },
  {
    label: 'Add a column',
    icon: Columns3,
    run: (editor) => editor.chain().focus().addColumnAfter().run(),
  },
  {
    label: 'Remove the table',
    icon: Trash2,
    run: (editor) => editor.chain().focus().deleteTable().run(),
  },
];
const HISTORY: Tool[] = [
  { label: 'Undo', icon: Undo2, run: (editor) => editor.chain().focus().undo().run() },
  { label: 'Redo', icon: Redo2, run: (editor) => editor.chain().focus().redo().run() },
];

/** Citations of sources that were corrected elsewhere. Without a connection, they stay. */
const refresh = (editor: TipTap) => {
  getSources()
    .then((sources) => {
      if (!editor.isDestroyed) refreshCitations(editor, sources);
    })
    .catch(() => undefined);
};

function FormattingBar({ editor, more = [] }: { editor: TipTap; more?: Tool[] }) {
  const { active, inTable } = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      active: TOOLS.flatMap(({ format }) => (format && current.isActive(format) ? [format] : [])),
      inTable: current.isActive('table'),
    }),
  });
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="s-card sticky bottom-3 z-10 mx-auto flex max-w-full gap-1 overflow-x-auto rounded-2xl p-2"
    >
      {[...TOOLS, ...(inTable ? TABLE_TOOLS : [ADD_TABLE]), ...more, ...HISTORY].map(
        ({ label, icon: Icon, format, run }) => (
          <IconButton
            key={label}
            onMouseDown={(event) => {
              // The writing keeps the focus, so a phone's keyboard stays up.
              event.preventDefault();
            }}
            label={label}
            aria-pressed={format ? active.includes(format) : undefined}
            onClick={() => {
              run(editor);
            }}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden />
          </IconButton>
        ),
      )}
    </div>
  );
}

function Toolbar({ editor, course }: { editor: TipTap; course: CourseCode }) {
  const [open, setOpen] = useState<'evidence' | 'source'>();
  const close = () => {
    setOpen(undefined);
  };
  const insert = (content: JSONContent | JSONContent[]) => {
    editor.chain().focus().insertContent(content).run();
    close();
  };
  const add: Tool[] = [
    {
      label: 'Add evidence',
      icon: Image,
      run: () => {
        setOpen('evidence');
      },
    },
    {
      label: 'Cite a source',
      icon: BookMarked,
      run: () => {
        setOpen('source');
      },
    },
  ];
  return (
    <>
      <FormattingBar editor={editor} more={add} />
      {open === 'evidence' && (
        <EvidenceDialog
          course={course}
          onClose={close}
          onChoose={({ id, title }) => {
            forgetBoard();
            // With a line below it to go on writing. Otherwise the next thing would replace it.
            insert([{ type: 'evidence', attrs: { id, title } }, { type: 'paragraph' }]);
          }}
        />
      )}
      {open === 'source' && (
        <SourceDialog
          onClose={close}
          onChanged={() => {
            refresh(editor);
          }}
          onChoose={(source) => {
            insert({ type: 'citation', attrs: { id: source.id, label: citationOf(source) } });
          }}
        />
      )}
    </>
  );
}

interface Comments {
  threads: readonly TextThread[];
  openId: string | undefined;
  /** Somebody chose the words of a comment. */
  onOpen: (id: string) => void;
}

/** Shows which words were commented on, and brings those of the open comment into view. */
function useCommentMarks(editor: TipTap | null, { threads, openId }: Omit<Comments, 'onOpen'>) {
  useEffect(() => {
    if (editor) markComments(editor, { threads, openId });
  }, [editor, threads, openId]);
  useEffect(() => {
    // Elsewhere it would take the reader away from the comment.
    if (!editor || openId === undefined || !isBesideText()) return;
    editor.view.dom
      .querySelector(`[data-comment="${openId}"]`)
      ?.scrollIntoView({ block: 'center' });
  }, [editor, openId]);
}

/** The comment whose words are here. */
const commentAt = ({ target }: MouseEvent): string | undefined =>
  target instanceof Element
    ? target.closest<HTMLElement>('[data-comment]')?.dataset['comment']
    : undefined;

/** Where a section is written. `text` is only read once: give it a new `key` to replace it. */
export function Editor({
  label,
  text,
  course,
  onChange,
  threads,
  openId,
  onOpen,
}: Comments & {
  label: string;
  course: CourseCode;
  text: string;
  onChange: (markdown: string, words: string) => void;
}) {
  const { dataSaver } = usePortalSession().session.appearance;
  const extensions = useMemo(() => extensionsFor(!dataSaver), [dataSaver]);
  const editor = useEditor({
    ...SETTINGS,
    extensions,
    content: text,
    editorProps: {
      attributes: {
        class: 'writing',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getMarkdown(), wordsIn(current));
    },
  });
  useEffect(() => {
    if (editor && text.includes('](cite:')) refresh(editor);
  }, [editor, text]);
  useCommentMarks(editor, { threads, openId });
  if (!editor) return null;
  return (
    <>
      <EditorContent
        editor={editor}
        className="flex flex-1 flex-col"
        onClick={(event) => {
          const id = commentAt(event);
          if (id !== undefined) onOpen(id);
        }}
      />
      <Toolbar editor={editor} course={course} />
    </>
  );
}

/** Formatted text that is not part of a workbook, such as a lesson. Also only read once. */
export function TextEditor({
  label,
  text,
  onChange,
}: {
  label: string;
  text: string;
  onChange: (markdown: string) => void;
}) {
  const editor = useEditor({
    ...SETTINGS,
    extensions: EXTENSIONS,
    content: text,
    editorProps: {
      attributes: {
        class: 'writing',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getMarkdown());
    },
  });
  if (!editor) return null;
  return (
    <>
      <EditorContent editor={editor} />
      <FormattingBar editor={editor} />
    </>
  );
}

/** Shows Markdown without ever putting HTML into the page as it came. */
export function ReadOnly({ label, text }: { label: string; text: string }) {
  const { dataSaver } = usePortalSession().session.appearance;
  const editor = useEditor({
    ...SETTINGS,
    extensions: extensionsFor(!dataSaver),
    content: text,
    editable: false,
    editorProps: {
      attributes: {
        class: 'writing',
        role: 'textbox',
        'aria-readonly': 'true',
        'aria-label': label,
      },
    },
  });
  return <EditorContent editor={editor} />;
}

/** Somebody else's section, for staff to read. They choose words in it to comment on. */
export function CommentedText({
  label,
  text,
  threads,
  openId,
  onOpen,
  onChoose,
}: Comments & { label: string; text: string; onChoose: (quote: QuotedWords) => void }) {
  const editor = useEditor({
    ...SETTINGS,
    extensions: extensionsFor(false, false),
    content: text,
    editable: false,
    editorProps: {
      attributes: {
        class: 'writing',
        role: 'textbox',
        'aria-readonly': 'true',
        'aria-multiline': 'true',
        'aria-label': label,
        // So that the words can be selected with the keyboard as well.
        tabindex: '0',
      },
    },
    onSelectionUpdate: ({ editor: current }) => {
      const quote = selectedQuote(current);
      if (quote) onChoose(quote);
    },
  });
  useCommentMarks(editor, { threads, openId });
  return (
    <EditorContent
      editor={editor}
      onClick={(event) => {
        const id = commentAt(event);
        if (id !== undefined) onOpen(id);
      }}
    />
  );
}

const CLASS_SCREEN = {
  ...SETTINGS,
  extensions: extensionsFor(false, false),
  editable: false,
  editorProps: {
    attributes: {
      class: 'writing',
      role: 'textbox',
      'aria-readonly': 'true',
      'aria-label': 'What is being shared',
    },
  },
};

/** What somebody writes right now, for the class screen. Needs nobody to be signed in. */
export function LiveText({ text, onShown }: { text: string; onShown: () => void }) {
  const editor = useEditor({ ...CLASS_SCREEN, content: text });
  useEffect(() => {
    if (!editor) return;
    editor.commands.setContent(text, { contentType: 'markdown', emitUpdate: false });
    onShown();
  }, [editor, text, onShown]);
  return <EditorContent editor={editor} />;
}
