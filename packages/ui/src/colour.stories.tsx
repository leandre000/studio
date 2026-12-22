import type { Meta, StoryObj } from '@storybook/react-vite';

const meta = { title: 'Foundations/Colour and type' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const fills = [
  ['Primary Blue', '--blue-300', '--text-on-bright'],
  ['Secondary Blue', '--blue-500', '--text-on-bright'],
  ['Growth Purple', '--purple-600', '--text-on-purple'],
  ['Cyan Glow', '--cyan-400', '--text-on-bright'],
  ['Success Green', '--green-400', '--text-on-bright'],
  ['Achievement Gold', '--gold-400', '--text-on-bright'],
  ['Under Review', '--orange-400', '--text-on-bright'],
  ['Revision Needed', '--red-400', '--text-on-bright'],
] as const;
const statuses = ['verified', 'review', 'peer', 'revision', 'draft'] as const;

/** The axe check on this story proves every text and fill pair is readable in both themes. */
export const Colour: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 24 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {fills.map(([name, fill, text]) => (
          <div
            key={name}
            style={{
              width: 160,
              padding: 16,
              borderRadius: 16,
              background: `var(${fill})`,
              color: `var(${text})`,
            }}
          >
            {name}
          </div>
        ))}
      </div>
      {(['--bg', '--bg-deep', '--surface', '--raised'] as const).map((background) => (
        <div
          key={background}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
            padding: 16,
            background: `var(${background})`,
          }}
        >
          <span>Text</span>
          <span className="s-muted">Muted text</span>
          <span style={{ color: 'var(--link)' }}>Link</span>
          {statuses.map((status) => (
            <span
              key={status}
              className="s-small"
              style={{
                padding: '4px 10px',
                background: `var(--st-${status}-bg)`,
                color: `var(--st-${status})`,
              }}
            >
              {status}
            </span>
          ))}
        </div>
      ))}
    </div>
  ),
};

export const Type: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 16 }}>
      <p className="s-display">Mwiriwe, Aline</p>
      <h1 className="s-h1">Your research journey</h1>
      <h2 className="s-h2">Field Surveys</h2>
      <h3 className="s-h3">Placing the quadrats</h3>
      <p className="s-body-lg">Say how you picked the random points.</p>
      <p className="s-small s-muted">Course 2 of 6</p>
      <p className="s-caption">Under review</p>
      <p className="s-stat">48,210</p>
    </div>
  ),
};
