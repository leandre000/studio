import type { Meta, StoryObj } from '@storybook/react-vite';
import { Bell } from 'lucide-react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button, IconButton } from './button.tsx';
import { Dialog, DialogClose } from './dialog.tsx';
import { Moment } from './moment.tsx';
import { useState } from 'react';
import { Tabs } from './tabs.tsx';
import { ToastProvider, useToast, type ToastMessage } from './toast.tsx';
import { Tooltip } from './tooltip.tsx';

const meta = { title: 'Controls/Overlays and tabs' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const EndSession = () => (
  <Dialog
    trigger={<Button>End session</Button>}
    title="End this session for everyone?"
    description="18 people are still writing. Their work is saved in their own workbooks."
    actions={
      <>
        <Button variant="primary">End session</Button>
        <DialogClose>
          <Button variant="ghost">Keep it running</Button>
        </DialogClose>
      </>
    }
  />
);

export const DialogOpen: Story = {
  render: EndSession,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'End session' }));
    const dialog = await screen.findByRole('dialog', { name: 'End this session for everyone?' });
    await expect(dialog).toHaveAccessibleDescription(/18 people are still writing/);
    await expect(dialog).toContainElement(document.activeElement as HTMLElement);
  },
};

export const DialogReturnsFocus: Story = {
  render: EndSession,
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole('button', { name: 'End session' });
    for (const close of [
      () => userEvent.keyboard('{Escape}'),
      () => userEvent.click(screen.getByRole('button', { name: 'Keep it running' })),
    ]) {
      await userEvent.click(trigger);
      await screen.findByRole('dialog');
      await close();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await expect(trigger).toHaveFocus();
    }
  },
};

const messages: ToastMessage[] = [
  { kind: 'success', title: 'Saved', detail: 'Placing the quadrats, 612 words.' },
  { kind: 'info', title: 'You are offline', detail: 'Keep writing. It will sync later.' },
  { kind: 'problem', title: 'The photo did not upload', detail: 'Check your connection.' },
];
const ToastButtons = () => {
  const show = useToast();
  return messages.map((message) => (
    <Button
      key={message.kind}
      onClick={() => {
        show(message);
      }}
    >
      Show {message.kind}
    </Button>
  ));
};

export const Toasts: Story = {
  render: () => (
    <ToastProvider>
      <div style={{ display: 'flex', gap: 12 }}>
        <ToastButtons />
      </div>
    </ToastProvider>
  ),
  play: async ({ canvas }) => {
    for (const kind of ['problem', 'success', 'info']) {
      await userEvent.click(canvas.getByRole('button', { name: `Show ${kind}` }));
    }
    // It loads with the first message.
    const region = await screen.findByRole('region', { name: /notifications/i });
    // The newest good news replaces the one before, and a problem stays.
    await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(2));
    const [first] = within(region).getAllByRole('button', { name: 'Close message' });
    // Radix ignores presses until it has counted the messages, one redraw later.
    await waitFor(() => expect(first).not.toHaveStyle({ pointerEvents: 'none' }));
    if (first) await userEvent.click(first);
    await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(1));
  },
};

const Celebrated = () => {
  const [isOpen, setIsOpen] = useState(true);
  const close = () => {
    setIsOpen(false);
  };
  if (!isOpen) return <p>Back to work.</p>;
  return (
    <Moment
      title="Random quadrats: verified"
      text="That’s real, checked work, Aline."
      sign={<Bell size={96} aria-hidden />}
      action={
        <Button variant="primary" onClick={close}>
          Back to Home
        </Button>
      }
      onClose={close}
    />
  );
};

export const MomentClosesWithEscape: Story = {
  render: () => <Celebrated />,
  play: async ({ canvas }) => {
    await expect(await screen.findByRole('dialog')).toHaveAccessibleName(
      'Random quadrats: verified',
    );
    await userEvent.keyboard('{Escape}');
    await expect(await canvas.findByText('Back to work.')).toBeVisible();
  },
};

export const TooltipOnFocus: Story = {
  render: () => (
    <Tooltip text="Notifications">
      <IconButton label="Notifications">
        <Bell size={20} aria-hidden />
      </IconButton>
    </Tooltip>
  ),
  play: async () => {
    await userEvent.tab();
    await expect(await screen.findByRole('tooltip')).toHaveTextContent('Notifications');
  },
};

export const TabsByKeyboard: Story = {
  render: () => (
    <Tabs
      label="Student work"
      tabs={[
        { value: 'writing', label: 'Writing', content: <p>1,248 words this week.</p> },
        { value: 'evidence', label: 'Evidence', content: <p>Nine items, two in review.</p> },
        { value: 'feedback', label: 'Feedback', content: <p>One change to make.</p> },
      ]}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
    await expect(canvas.getByRole('tab', { name: 'Evidence' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(canvas.getByRole('tabpanel')).toHaveTextContent('Nine items');
  },
};
