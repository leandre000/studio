import type { Meta, StoryObj } from '@storybook/react-vite';
import { Bell, Send } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { Button, IconButton, type ButtonProps } from './button.tsx';

const meta = {
  title: 'Controls/Button',
  component: Button,
  args: { children: 'Submit for review', loadingLabel: 'Submitting...', onClick: fn() },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

const samples: { variant: NonNullable<ButtonProps['variant']>; label: string; busy: string }[] = [
  { variant: 'primary', label: 'Submit for review', busy: 'Submitting...' },
  { variant: 'secondary', label: 'Request revision', busy: 'Requesting...' },
  { variant: 'ghost', label: 'Leave feedback', busy: 'Sending...' },
  { variant: 'danger', label: 'Delete this draft', busy: 'Deleting...' },
];

/** Compare with docs/design/ui-0.5/images/Controls.webp. */
export const EveryState: Story = {
  parameters: {
    pseudo: { hover: '.is-hover', active: '.is-pressed', focusVisible: '.is-focus' },
  },
  render: () => (
    <div style={{ display: 'grid', gap: 28 }}>
      {samples.map(({ variant, label, busy }) => (
        <div key={variant} style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
          <Button variant={variant}>{label}</Button>
          {['is-hover', 'is-pressed', 'is-focus'].map((state) => (
            <Button key={state} variant={variant} className={state}>
              {label}
            </Button>
          ))}
          <Button variant={variant} loading loadingLabel={busy}>
            {label}
          </Button>
          <Button variant={variant} disabledReason="Methodology has no text yet.">
            {label}
          </Button>
        </div>
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        {['', 'is-hover', 'is-pressed', 'is-focus'].map((state) => (
          <IconButton key={state} label="Notifications" className={state}>
            <Bell size={20} aria-hidden />
          </IconButton>
        ))}
        <IconButton label="Notifications" loading>
          <Bell size={20} aria-hidden />
        </IconButton>
        <IconButton label="Notifications" disabledReason="Turned off in your settings.">
          <Bell size={20} aria-hidden />
        </IconButton>
      </div>
    </div>
  ),
};

export const Primary: Story = {
  args: { variant: 'primary', icon: <Send size={18} aria-hidden /> },
  play: async ({ canvas, args }) => {
    const button = canvas.getByRole('button', { name: 'Submit for review' });
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await expect(getComputedStyle(button).outlineWidth).toBe('3px');
    await userEvent.keyboard('{Enter}');
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

/** Two controls that a thumb can hit: at least 48 by 48 px (UI-12). */
export const TouchTargets: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 12 }}>
      <Button variant="ghost">Go</Button>
      <IconButton label="Notifications">
        <Bell size={20} aria-hidden />
      </IconButton>
    </div>
  ),
  play: async ({ canvas }) => {
    for (const button of canvas.getAllByRole('button')) {
      const { width, height } = button.getBoundingClientRect();
      await expect(width).toBeGreaterThanOrEqual(48);
      await expect(height).toBeGreaterThanOrEqual(48);
    }
  },
};

export const DisabledSaysWhy: Story = {
  args: { variant: 'primary', type: 'submit', disabledReason: 'Methodology has no text yet.' },
  play: async ({ canvas, args }) => {
    const button = canvas.getByRole('button');
    await expect(button).toHaveAccessibleDescription('Methodology has no text yet.');
    await expect(canvas.getByText('Methodology has no text yet.')).toBeVisible();
    await userEvent.click(button);
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

const onSubmit = fn();

/** Pressing again while it works does nothing, and the button keeps its width. */
export const LoadingLocksTheForm: Story = {
  render: function Render() {
    const [loading, setLoading] = useState(false);
    const submit = (event: SubmitEvent) => {
      event.preventDefault();
      onSubmit();
      setLoading(true);
    };
    return (
      <form onSubmit={submit}>
        <Button
          variant="primary"
          type="submit"
          loading={loading}
          loadingLabel="Creating account..."
        >
          Create my account
        </Button>
      </form>
    );
  },
  play: async ({ canvas }) => {
    onSubmit.mockClear();
    const button = canvas.getByRole('button', { name: 'Create my account' });
    const { width } = button.getBoundingClientRect();
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAccessibleName('Creating account...'));
    await expect(button.getBoundingClientRect().width).toBe(width);
    button.focus();
    await userEvent.keyboard('{Enter}');
    await expect(onSubmit).toHaveBeenCalledOnce();
  },
};
