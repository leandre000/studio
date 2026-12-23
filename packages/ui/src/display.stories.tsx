import type { Meta, StoryObj } from '@storybook/react-vite';
import { GraduationCap } from 'lucide-react';
import { expect } from 'storybook/test';
import { Badge, HealthBadge, StatusBadge } from './badge.tsx';
import { Button } from './button.tsx';
import { GlassCard } from './card.tsx';
import { GuideOrb } from './guide-orb.tsx';
import { EmptyState, Loading, Skeleton } from './placeholder.tsx';
import { ProgressBar, ProgressRing } from './progress.tsx';

const meta = { title: 'Display/Cards, status and progress' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const row = { display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' } as const;

/** Words, an icon and a colour for each: [FR-REV-009] [NFR-USE-003]. */
export const Statuses: Story = {
  render: () => (
    <div style={row}>
      <StatusBadge status="verified" />
      <StatusBadge status="under_review" />
      <StatusBadge status="peer_reviewed" />
      <StatusBadge status="revision_needed" />
      <StatusBadge status="draft" />
      <StatusBadge status="revision_needed">One change to make</StatusBadge>
      <HealthBadge health="on_track" />
      <HealthBadge health="needs_conversation" />
      <HealthBadge health="at_risk" />
      <Badge icon={<GraduationCap size={16} strokeWidth={1.75} aria-hidden />}>Staff only</Badge>
    </div>
  ),
};

export const Cards: Story = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 24 }}>
      {(['flat', 'lifted', 'hero', 'glow'] as const).map((variant) => (
        <GlassCard key={variant} variant={variant} as="article">
          <h2 className="s-h3">Placing the quadrats</h2>
          <p>A {variant} card.</p>
        </GlassCard>
      ))}
    </div>
  ),
};

export const Progress: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 24, maxWidth: 480 }}>
      <div style={row}>
        <ProgressRing label="Outcomes verified" value={7} max={12} valueText="7 of 12">
          7/12
        </ProgressRing>
        <ProgressRing label="Outcomes in review" value={0} max={12} valueText="0 of 12">
          0/12
        </ProgressRing>
        <ProgressRing label="Outcomes shared" value={14} max={12} valueText="14 of 12">
          14/12
        </ProgressRing>
        <GuideOrb />
        <GuideOrb state="thinking" />
        <GuideOrb state="success" />
      </div>
      <ProgressBar label="Words written" value={620} max={1000} valueText="620 of 1,000 words" />
      <ProgressBar label="Nothing to measure yet" value={0} max={0} />
    </div>
  ),
  play: async ({ canvas }) => {
    const valueNow = (name: string) =>
      canvas.getByRole('progressbar', { name }).getAttribute('aria-valuenow');
    await expect(valueNow('Outcomes verified')).toBe('58');
    await expect(valueNow('Outcomes shared')).toBe('100');
    await expect(valueNow('Nothing to measure yet')).toBe('0');
    await expect(canvas.getByRole('progressbar', { name: 'Words written' })).toHaveAttribute(
      'aria-valuetext',
      '620 of 1,000 words',
    );
  },
};

export const LoadingShapes: Story = {
  render: () => (
    <Loading label="Loading your workbook">
      <div style={{ display: 'grid', gap: 16, maxWidth: 420 }}>
        <div style={{ ...row, flexWrap: 'nowrap' }}>
          <Skeleton shape="circle" />
          <div style={{ flex: 1, display: 'grid', gap: 8 }}>
            <Skeleton width="60%" />
            <Skeleton width="40%" />
          </div>
        </div>
        <Skeleton shape="block" />
      </div>
    </Loading>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading your workbook');
  },
};

export const Empty: Story = {
  render: () => (
    <EmptyState
      title="No cohort yet"
      art={<GuideOrb />}
      action={<Button variant="primary">Create a cohort</Button>}
    >
      Create one and invite your students. The review queue fills in as they start to write.
    </EmptyState>
  ),
};
