'use client';

import { IconButton } from '@studio/ui';
import type { Editor as TipTap } from '@tiptap/core';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  Bold,
  Columns3,
  Heading2,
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

/** What a workbook can hold. The API takes out anything else. */
const EXTENSIONS = [
  // Markdown has no underline.
  StarterKit.configure({ underline: false, link: { openOnClick: false } }),
  TableKit.configure({ table: { resizable: false } }),
  Markdown,
];

// The security policy blocks styles that a script adds, so they are in globals.css.
const SETTINGS = {
  extensions: EXTENSIONS,
  contentType: 'markdown',
  injectCSS: false,
  immediatelyRender: false,
} as const;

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

function Toolbar({ editor }: { editor: TipTap }) {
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
      {[...TOOLS, ...(inTable ? TABLE_TOOLS : [ADD_TABLE]), ...HISTORY].map(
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

/** Where a section is written. `text` is only read once: give it a new `key` to replace it. */
export function Editor({
  label,
  text,
  onChange,
}: {
  label: string;
  text: string;
  onChange: (markdown: string, words: string) => void;
}) {
  const editor = useEditor({
    ...SETTINGS,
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
  if (!editor) return null;
  return (
    <>
      <EditorContent editor={editor} className="flex flex-1 flex-col" />
      <Toolbar editor={editor} />
    </>
  );
}

/** Shows Markdown without ever putting HTML into the page as it came. */
export function ReadOnly({ label, text }: { label: string; text: string }) {
  const editor = useEditor({
    ...SETTINGS,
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
