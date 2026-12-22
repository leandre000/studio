import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Button } from './button.tsx';
import { DataTable, type Column } from './data-table.tsx';
import { EmptyState } from './placeholder.tsx';

interface Person {
  id: string;
  name: string;
  role: string;
  words: number;
}

const people: Person[] = [
  { id: '1', name: 'Dr. Mukamana', role: 'Course lead', words: 0 },
  { id: '2', name: 'Aline Uwase', role: 'Student', words: 1248 },
  { id: '3', name: 'Eric Ndayisaba', role: 'Student', words: 612 },
];

const columns: Column<Person>[] = [
  { key: 'name', header: 'Person', width: '40%', render: (person) => person.name },
  { key: 'role', header: 'Role', render: (person) => person.role },
  {
    key: 'words',
    header: 'Words',
    align: 'end',
    render: (person) => person.words.toLocaleString('en'),
  },
  {
    key: 'manage',
    header: 'Actions',
    hideHeader: true,
    render: (person) => <Button aria-label={`Manage ${person.name}`}>Manage</Button>,
  },
];

const meta = {
  title: 'Display/Data table',
  component: DataTable<Person>,
  args: {
    label: 'Everyone with an account',
    columns,
    rows: people,
    rowKey: (person) => person.id,
    empty: <EmptyState title="Nobody here yet">Invite someone to get started.</EmptyState>,
  },
} satisfies Meta<typeof DataTable<Person>>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithRows: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table', { name: 'Everyone with an account' })).toBeVisible();
    await expect(canvas.getByRole('rowheader', { name: 'Aline Uwase' })).toBeVisible();
    await expect(canvas.getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
  },
};

export const WhileLoading: Story = {
  args: { rows: [], loading: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    await expect(canvas.queryByText('Nobody here yet')).toBeNull();
  },
};

export const WithoutRows: Story = {
  args: { rows: [] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(canvas.getByRole('heading', { name: 'Nobody here yet' })).toBeVisible();
  },
};
