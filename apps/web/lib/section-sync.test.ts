import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api.ts';
import type { Draft, DraftStore } from './drafts.ts';
import { SectionSync } from './section-sync.ts';
import type { Section, SectionChange } from './workbook.ts';

const conflict = () => new ApiError({ code: 'CONFLICT_REVISION', detail: 'Changed elsewhere' });

/** The API and this device, both in memory. */
function setUp({ text = 'Start', draft }: { text?: string; draft?: Partial<Draft> } = {}) {
  const online: Section = {
    id: 'section',
    position: 1,
    title: 'Findings',
    contentMd: text,
    maturity: 'outline',
    reviewer: null,
    revision: 1,
    wordCount: 0,
    updatedAt: '',
  };
  const versions: string[] = [];
  const device = new Map<string, Draft>();
  if (draft) {
    device.set('section', {
      sectionId: 'section',
      contentMd: text,
      baseMd: text,
      baseRevision: 1,
      ...draft,
    });
  }
  const drafts: DraftStore = {
    read: (id) => Promise.resolve(device.get(id)),
    write: (value) => {
      device.set(value.sectionId, value);
      return Promise.resolve();
    },
    remove: (id) => {
      device.delete(id);
      return Promise.resolve();
    },
  };
  const apply = ({ keepBoth, ...change }: SectionChange) => {
    if (keepBoth) versions.push(online.contentMd, change.contentMd ?? online.contentMd);
    Object.assign(online, change, { revision: online.revision + 1 });
  };
  const save = vi.fn((revision: number, change: SectionChange) => {
    if (revision !== online.revision) return Promise.reject(conflict());
    apply(change);
    return Promise.resolve({ ...online });
  });
  const start = () =>
    new SectionSync({
      section: { ...online },
      draft: device.get('section'),
      drafts,
      save,
      fetchSection: () => Promise.resolve({ ...online }),
    });
  return { online, versions, device, drafts, save, start, elsewhere: apply };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('[FR-WBK-002] autosave', () => {
  it('writes to the device at once, and online after a pause', async () => {
    const { online, device, save, start } = setUp();
    const sync = start();
    sync.change('Start here');
    expect(device.get('section')?.contentMd).toBe('Start here');
    expect(sync.getState().status).toBe('saving');
    await vi.advanceTimersByTimeAsync(2900);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(online.contentMd).toBe('Start here');
    expect(sync.getState().status).toBe('saved');
    expect(device.size).toBe(0);
  });

  it('saves at least every 5 seconds while typing goes on', async () => {
    const { online, start } = setUp();
    const sync = start();
    for (let second = 1; second <= 6; second++) {
      sync.change(`word ${second}`);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(online.contentMd).toBe('word 5');
  });

  it('keeps what is typed while a save is on its way', async () => {
    const { online, device, save, start } = setUp();
    const sync = start();
    let answer = () => {};
    save.mockImplementationOnce(async (_revision, change) => {
      await new Promise<void>((resolve) => (answer = resolve));
      Object.assign(online, change, { revision: 2 });
      return { ...online };
    });
    sync.change('one');
    await vi.advanceTimersByTimeAsync(3000);
    sync.change('one two');
    answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(device.get('section')).toMatchObject({ contentMd: 'one two', baseRevision: 2 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(online.contentMd).toBe('one two');
  });

  it('[FR-WBK-003] brings back an earlier version, and keeps the text it replaces', async () => {
    const { online, versions, start } = setUp();
    const sync = start();
    sync.restore('Older');
    await vi.advanceTimersByTimeAsync(0);
    expect(online.contentMd).toBe('Older');
    expect(versions).toEqual(['Start', 'Older']);
    expect(sync.getState().edition).toBe(1);
  });

  it('[FR-WBK-006] saves how far along the section is', async () => {
    const { online, start } = setUp();
    start().setMaturity('drafting');
    await vi.advanceTimersByTimeAsync(0);
    expect(online).toMatchObject({ maturity: 'drafting', contentMd: 'Start' });
  });
});

describe('[FR-WBK-010] [NFR-REL-004] without a connection', () => {
  it('says so, keeps the text here, and saves once the connection is back', async () => {
    const { online, device, save, start } = setUp();
    const sync = start();
    save.mockRejectedValueOnce(new ApiError()).mockRejectedValueOnce(new ApiError());
    sync.change('Written in the field');
    await vi.advanceTimersByTimeAsync(3000);
    expect(sync.getState()).toMatchObject({ status: 'offline', onDevice: true });
    expect(device.get('section')?.contentMd).toBe('Written in the field');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sync.getState().status).toBe('offline');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(online.contentMd).toBe('Written in the field');
    expect(sync.getState().status).toBe('saved');
  });

  it('picks up unsaved text from an earlier visit', async () => {
    const { online, start } = setUp({ draft: { contentMd: 'Left behind' } });
    const sync = start();
    expect(sync.text).toBe('Left behind');
    await vi.advanceTimersByTimeAsync(3000);
    expect(online.contentMd).toBe('Left behind');
  });

  it('says when the device cannot keep the text either', async () => {
    const { drafts, start } = setUp();
    drafts.write = () => Promise.reject(new Error('not allowed'));
    const sync = start();
    sync.change('x');
    await vi.advanceTimersByTimeAsync(0);
    expect(sync.getState().onDevice).toBe(false);
  });

  it('stops trying, and says why, when the text cannot be accepted', async () => {
    const { device, save, start } = setUp();
    save.mockRejectedValueOnce(
      new ApiError({ code: 'VALIDATION_FAILED', detail: 'Too long to save' }),
    );
    const sync = start();
    sync.change('x');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(sync.getState()).toMatchObject({ status: 'failed', problem: 'Too long to save' });
    expect(device.has('section')).toBe(true);
  });
});

describe('changed on another device', () => {
  const clash = async () => {
    const parts = setUp();
    const sync = parts.start();
    parts.elsewhere({ contentMd: 'From the phone' });
    sync.change('From the laptop');
    await vi.advanceTimersByTimeAsync(3000);
    expect(sync.getState()).toMatchObject({ status: 'conflict', theirs: 'From the phone' });
    expect(parts.online.contentMd).toBe('From the phone');
    return { ...parts, sync };
  };

  it('keeps my text, and theirs as a version', async () => {
    const { online, versions, sync } = await clash();
    sync.choose('mine');
    await vi.advanceTimersByTimeAsync(0);
    expect(online.contentMd).toBe('From the laptop');
    expect(versions).toContain('From the phone');
    expect(sync.getState().status).toBe('saved');
  });

  it('takes their text, and keeps mine as a version', async () => {
    const { online, versions, device, sync } = await clash();
    sync.choose('theirs');
    await vi.advanceTimersByTimeAsync(0);
    expect(online.contentMd).toBe('From the phone');
    expect(sync.text).toBe('From the phone');
    expect(sync.getState()).toMatchObject({ status: 'saved', edition: 1 });
    expect(versions).toContain('From the laptop');
    expect(device.size).toBe(0);
  });

  it('keeps my text on the device until I choose, also after a reload', async () => {
    const { save, sync, start } = await clash();
    sync.change('From the laptop, more');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    const reloaded = start();
    expect(reloaded.getState()).toMatchObject({ status: 'conflict', theirs: 'From the phone' });
    expect(reloaded.text).toBe('From the laptop, more');
  });

  it('does not ask when only the answer to my own save got lost', async () => {
    const { online, save, elsewhere, start } = setUp();
    const sync = start();
    save.mockImplementationOnce((_revision, change) => {
      elsewhere(change);
      return Promise.reject(new ApiError());
    });
    sync.change('Mine');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(online.contentMd).toBe('Mine');
    expect(sync.getState().status).toBe('saved');
  });

  it('does not ask when the text is untouched on one side', async () => {
    const { online, elsewhere, start } = setUp();
    const sync = start();
    elsewhere({ maturity: 'final' });
    sync.change('Mine');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(online).toMatchObject({ contentMd: 'Mine', maturity: 'final' });
    elsewhere({ contentMd: 'Theirs' });
    sync.setMaturity('drafting');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sync.text).toBe('Theirs');
    expect(online).toMatchObject({ contentMd: 'Theirs', maturity: 'drafting' });
  });
});
