import type { Meta, StoryObj } from '@storybook/react-vite';
import { House, Image, PenLine, Route, User } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { applyAppearance } from './appearance.ts';
import { BottomNav, type NavLinkProps } from './bottom-nav.tsx';

const items = [
  { href: '/home', label: 'Home', icon: <House size={24} strokeWidth={1.75} aria-hidden /> },
  { href: '/journey', label: 'Journey', icon: <Route size={24} strokeWidth={1.75} aria-hidden /> },
  {
    href: '/write',
    label: 'Write',
    icon: <PenLine size={26} strokeWidth={1.75} aria-hidden />,
    raised: true,
  },
  {
    href: '/evidence',
    label: 'Evidence',
    icon: <Image size={24} strokeWidth={1.75} aria-hidden />,
  },
  { href: '/you', label: 'You', icon: <User size={24} strokeWidth={1.75} aria-hidden /> },
];

function PhoneNav() {
  const [current, setCurrent] = useState('/home');
  const [Link] = useState(() => ({ href, children, ...rest }: NavLinkProps) => (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        setCurrent(href);
      }}
    >
      {children}
    </a>
  ));
  return <BottomNav items={items} current={current} link={Link} />;
}

const meta = {
  title: 'Display/Phone navigation',
  render: () => <PhoneNav />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const MovesToThePage: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current');
    const journey = canvas.getByRole('link', { name: 'Journey' });
    await userEvent.click(journey);
    await expect(journey).toHaveAttribute('aria-current', 'page');
    await expect(canvas.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');

    for (const link of canvas.getAllByRole('link')) {
      const { width, height } = link.getBoundingClientRect();
      await expect(Math.min(width, height)).toBeGreaterThanOrEqual(48);
    }
  },
};

export const ReducedEffects: Story = {
  play: async ({ canvas }) => {
    applyAppearance(document.documentElement, {
      theme: 'dark',
      reduceEffects: true,
      dataSaver: false,
    });
    const link = canvas.getByRole('link', { name: 'Home' });
    const icon = link.querySelector('.s-nav__icon');
    if (!icon) throw new Error('No icon');
    await expect(getComputedStyle(icon).animationName).toBe('none');
    await expect(getComputedStyle(link).transitionDuration).toBe('0.16s');
  },
};

/** The bar would cover what someone is typing. */
export const HidesForTheKeyboard: Story = {
  play: async ({ canvas }) => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error('No visual viewport');
    const resizeTo = (height: number) => {
      Object.defineProperty(viewport, 'height', { configurable: true, value: height });
      viewport.dispatchEvent(new Event('resize'));
    };
    try {
      resizeTo(window.innerHeight - 300);
      await waitFor(() => expect(canvas.queryByRole('navigation')).toBeNull());
      resizeTo(window.innerHeight);
      await waitFor(() => expect(canvas.getByRole('navigation')).toBeVisible());
    } finally {
      Reflect.deleteProperty(viewport, 'height');
    }
  },
};
