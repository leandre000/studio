import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FrameSender } from './frame-sender.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setUp() {
  let text = 'one';
  const send = vi.fn((_text: string) => Promise.resolve());
  const sender = new FrameSender(send, () => text);
  return {
    send,
    sender,
    write: (next: string) => {
      text = next;
      sender.changed();
    },
    sent: () => send.mock.calls.map(([sentText]) => sentText),
  };
}

it('sends nothing until the class screen shows it', async () => {
  const { sender, write, sent } = setUp();
  write('private');
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent()).toEqual([]);
  sender.start();
  expect(sent()).toEqual(['private']);
});

it('sends at most once a second, and the last words always', async () => {
  const { sender, write, sent } = setUp();
  sender.start();
  for (const text of ['a', 'ab', 'abc']) {
    write(text);
    await vi.advanceTimersByTimeAsync(200);
  }
  expect(sent()).toEqual(['one']);
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent()).toEqual(['one', 'abc']);
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent()).toHaveLength(2);
});

it('sends nothing after sharing stops, not even what was waiting', async () => {
  const { sender, write, sent } = setUp();
  sender.start();
  write('a secret');
  sender.stop();
  write('more');
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent()).toEqual(['one']);
});

it('waits longer after a failure, then sends what is there by then', async () => {
  const { send, sender, write, sent } = setUp();
  send.mockRejectedValueOnce(new Error('offline'));
  sender.start();
  await vi.advanceTimersByTimeAsync(1000);
  write('two');
  await vi.advanceTimersByTimeAsync(3000);
  expect(sent()).toEqual(['one']);
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent()).toEqual(['one', 'two']);
});
