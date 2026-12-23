import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test';
import { Checkbox, Switch } from './choice.tsx';
import { Input, Textarea } from './input.tsx';
import { Select } from './select.tsx';

const meta = {
  title: 'Controls/Fields',
  decorators: [
    (Story) => (
      <div style={{ display: 'grid', gap: 24, maxWidth: 480 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const provinces = [
  { value: 'kigali', label: 'Kigali' },
  { value: 'north', label: 'Northern Province' },
  { value: 'south', label: 'Southern Province' },
  { value: 'east', label: 'Eastern Province' },
  { value: 'west', label: 'Western Province' },
];
const onChange = fn();

export const TextareaStates: Story = {
  render: () => (
    <>
      <Textarea label="Note to Eric" defaultValue="The scale bar makes this easy to check." />
      <Textarea label="Your answer" placeholder="Write a reply" error="Write something first" />
      <Textarea label="Note" disabledReason="Somebody has already decided about this." />
    </>
  ),
};

export const InputStates: Story = {
  render: () => (
    <>
      <Input label="Section title" defaultValue="Placing the quadrats" />
      <Input label="Site name" placeholder="Nyabarongo wetland" hint="As it appears on your map." />
      <Input
        label="Email"
        type="email"
        defaultValue="aline.uwase@"
        error="This address is missing the part after the @ sign."
      />
      <Input
        label="Cohort"
        defaultValue="2027 research cohort"
        disabledReason="Only an administrator can change this."
      />
    </>
  ),
  play: async ({ canvas }) => {
    const email = canvas.getByLabelText('Email');
    await expect(email).toBeInvalid();
    await expect(email).toHaveAccessibleDescription(/missing the part after/);
    const cohort = canvas.getByLabelText('Cohort');
    await userEvent.type(cohort, 'x');
    await expect(cohort).toHaveValue('2027 research cohort');
  },
};

export const Password: Story = {
  render: () => <Input label="Password" type="password" autoComplete="current-password" />,
  play: async ({ canvas }) => {
    const input = canvas.getByLabelText('Password');
    await userEvent.type(input, 'umusozi mwiza');
    await expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(canvas.getByRole('button', { name: 'Show password' }));
    await expect(input).toHaveAttribute('type', 'text');
    await expect(input).toHaveValue('umusozi mwiza');
  },
};

export const SelectStates: Story = {
  render: () => (
    <>
      <Select label="Province" options={provinces} onValueChange={onChange} />
      <Select label="Second site" options={provinces} defaultValue="east" />
      <Select label="Third site" options={provinces} error="Choose a province to continue." />
      <Select label="Fourth site" options={provinces} disabledReason="Add a third site first." />
    </>
  ),
  play: async ({ canvas }) => {
    const province = canvas.getByLabelText('Province');
    await expect(canvas.getByLabelText('Fourth site')).toBeDisabled();
    province.focus();
    await userEvent.keyboard('{Enter}');
    const kigali = await screen.findByRole('option', { name: 'Kigali' });
    await waitFor(() => expect(kigali).toBeVisible());
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(province).toHaveTextContent('Northern Province'));
    await expect(onChange).toHaveBeenLastCalledWith('north');
  },
};

export const SelectOpen: Story = {
  parameters: {
    a11y: {
      // While the list is open, Radix hides the rest of the page from screen readers and
      // holds focus in the list, so the hidden trigger cannot be reached. axe flags it anyway.
      config: { rules: [{ id: 'aria-hidden-focus', enabled: false }] },
    },
  },
  render: () => <Select label="Province" options={provinces} defaultValue="south" />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByLabelText('Province'));
    const list = await screen.findByRole('listbox');
    await waitFor(() => expect(list).toBeVisible());
  },
};

export const CheckboxStates: Story = {
  render: () => (
    <>
      <Checkbox label="I have read the privacy notice" onCheckedChange={onChange} />
      <Checkbox label="Show my first name" hint="Otherwise you appear as Participant 7." />
      <Checkbox label="Include field photos" defaultChecked />
      <Checkbox label="Include raw data" disabledReason="This section has no data files yet." />
    </>
  ),
  play: async ({ canvas }) => {
    onChange.mockClear();
    const notice = canvas.getByRole('checkbox', { name: 'I have read the privacy notice' });
    await userEvent.click(canvas.getByText('I have read the privacy notice'));
    await expect(notice).toBeChecked();
    await expect(onChange).toHaveBeenLastCalledWith(true);

    const rawData = canvas.getByRole('checkbox', { name: 'Include raw data' });
    await userEvent.click(rawData);
    await expect(rawData).not.toBeChecked();
    await expect(rawData).toHaveAccessibleDescription('This section has no data files yet.');
  },
};

export const SwitchStates: Story = {
  render: () => (
    <>
      <Switch
        label="Calm mode"
        hint="Hides the writing ring, week streak, achievements and Pulse."
        onCheckedChange={onChange}
      />
      <Switch label="Data-saver" hint="Photos load only when you tap them." defaultChecked />
      <Switch label="Sounds" disabledReason="This browser cannot play sounds." />
    </>
  ),
  play: async ({ canvas }) => {
    onChange.mockClear();
    const calm = canvas.getByRole('switch', { name: 'Calm mode' });
    calm.focus();
    await userEvent.keyboard(' ');
    await expect(calm).toBeChecked();
    await expect(onChange).toHaveBeenLastCalledWith(true);

    const sounds = canvas.getByRole('switch', { name: 'Sounds' });
    await userEvent.click(sounds);
    await expect(sounds).not.toBeChecked();
  },
};
