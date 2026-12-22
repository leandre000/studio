import type { Meta, StoryObj } from '@storybook/react-vite';
import { Bell } from 'lucide-react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button, IconButton } from './button.tsx';
import { Dialog, DialogClose } from './dialog.tsx';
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
    for (const { kind } of messages) {
      await userEvent.click(canvas.getByRole('button', { name: `Show ${kind}` }));
    }
    const region = screen.getByRole('region', { name: /notifications/i });
    await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(3));
    const [first] = within(region).getAllByRole('button', { name: 'Close message' });
    if (first) await userEvent.click(first);
    await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(2));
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
