import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api.ts';
import { DraftSaver } from './draft-saver.ts';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const setUp = () => {
  const save = vi.fn((revision: number, _content: string) =>
    Promise.resolve({ revision: revision + 1 }),
  );
  return { save, saver: new DraftSaver<string>(1, 'start', save) };
};

describe('[FR-ADM-001] saving a course while somebody writes it', () => {
  it('waits for a pause, then saves the newest', async () => {
    const { save, saver } = setUp();
    saver.change('one');
    saver.change('two');
    expect(saver.getState().status).toBe('saving');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(save.mock.calls).toEqual([[1, 'two']]);
    expect(saver.getState().status).toBe('saved');
    expect(saver.revision).toBe(2);
  });

  it('saves what was written meanwhile, one request at a time', async () => {
    const { save, saver } = setUp();
    saver.change('one');
    const first = saver.flush();
    saver.change('two');
    expect(await saver.flush()).toBe(true);
    await first;
    expect(save.mock.calls).toEqual([
      [1, 'one'],
      [2, 'two'],
    ]);
  });

  it('tries again by itself when nothing answers', async () => {
    const { save, saver } = setUp();
    save.mockRejectedValueOnce(new ApiError());
    saver.change('one');
    expect(await saver.flush()).toBe(false);
    expect(saver.getState().status).toBe('offline');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(saver.getState().status).toBe('saved');
  });

  it('never writes over what somebody else saved', async () => {
    const { save, saver } = setUp();
    save.mockRejectedValueOnce(new ApiError({ code: 'CONFLICT_REVISION', detail: 'Changed' }));
    saver.change('one');
    expect(await saver.flush()).toBe(false);
    saver.change('two');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await saver.flush()).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
    expect(saver.getState()).toEqual({ status: 'conflict', problem: 'Changed' });
  });
});
