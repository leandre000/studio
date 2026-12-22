import type { Maturity } from '@studio/shared';
import { ApiError } from './api.ts';
import type { Draft, DraftStore } from './drafts.ts';
import type { SavedSection, Section, SectionChange } from './workbook.ts';

const IDLE_MS = 3000;
const LONGEST_WAIT_MS = 5000;
const RETRY_MS = 10_000;

/** Trouble that passes by itself, so saving is tried again. */
const PASSING = new Set<ApiError['code']>(['UNREACHABLE', 'INTERNAL', 'RATE_LIMITED']);

type SaveStatus = 'saved' | 'saving' | 'offline' | 'conflict' | 'failed';

export interface SyncState {
  status: SaveStatus;
  /** Whether the latest text is on this device. Some private windows do not allow it. */
  onDevice: boolean;
  maturity: Maturity;
  /** Goes up when the text is replaced by something other than typing. */
  edition: number;
  /** What the other device wrote, while the student has not chosen yet. */
  theirs?: string;
  problem?: string;
}

interface Parts {
  section: Section;
  draft: Draft | undefined;
  drafts: DraftStore;
  save: (revision: number, change: SectionChange) => Promise<SavedSection>;
  /** The section as it is online now. */
  fetchSection: () => Promise<Section>;
}

type Online = Pick<Section, 'contentMd' | 'revision' | 'maturity'>;

/**
 * Keeps one section on this device and online (TDB 2.2 A). Every change goes to the device
 * at once, and online after a pause. Text written elsewhere in the meantime is never
 * overwritten: the student chooses, and the other text stays among the earlier versions.
 */
export class SectionSync {
  readonly #parts: Parts;
  readonly #listeners = new Set<() => void>();
  #state: SyncState;
  #text: string;
  #online: Online;
  /** What is online, while the student has not chosen yet. */
  #theirs: Online | undefined;
  #isSending = false;
  #keepBoth = false;
  /** The text to go back to, once the student's own has been kept as a version. */
  #afterwards: string | undefined;
  #idleTimer: ReturnType<typeof setTimeout> | undefined;
  #latestTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(parts: Parts) {
    const { section, draft } = parts;
    this.#parts = parts;
    this.#text = section.contentMd;
    this.#online = section;
    this.#state = { status: 'saved', onDevice: true, maturity: section.maturity, edition: 0 };
    if (draft && draft.contentMd !== section.contentMd) {
      this.#text = draft.contentMd;
      this.#online = { ...section, contentMd: draft.baseMd, revision: draft.baseRevision };
      this.#catchUp(section);
    }
  }

  get text(): string {
    return this.#text;
  }

  readonly getState = (): SyncState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** The student typed. */
  change(text: string): void {
    if (text === this.#text) return;
    this.#text = text;
    this.#keepOnDevice();
    this.#saveSoon();
  }

  setMaturity(maturity: Maturity): void {
    this.#set({ maturity });
    void this.flush();
  }

  /** Brings back an earlier version. What was there is kept as a version too. */
  restore(text: string): void {
    this.#keepBoth = true;
    this.#replaceText(text);
    void this.flush();
  }

  /** Settles a conflict. The text that is not chosen is kept as an earlier version. */
  choose(whose: 'mine' | 'theirs'): void {
    if (!this.#theirs) return;
    this.#online = this.#theirs;
    this.#theirs = undefined;
    if (whose === 'theirs') this.#afterwards = this.#online.contentMd;
    this.#keepBoth = true;
    this.#set({ status: 'saving', theirs: undefined });
    void this.flush();
  }

  /** Saves online now, if there is anything to save. */
  async flush(): Promise<void> {
    this.#stopTimers();
    if (this.#isSending || this.#state.status === 'conflict') return;
    const contentMd = this.#text;
    const { maturity } = this.#state;
    const change: SectionChange = {
      ...(contentMd !== this.#online.contentMd && { contentMd }),
      ...(maturity !== this.#online.maturity && { maturity }),
      ...(this.#keepBoth && { keepBoth: true }),
    };
    if (change.contentMd === undefined && change.maturity === undefined) {
      this.#finish();
      return;
    }

    this.#isSending = true;
    this.#set({ status: 'saving', problem: undefined });
    try {
      const { revision } = await this.#parts.save(this.#online.revision, change);
      this.#online = { contentMd, maturity, revision };
    } catch (error) {
      this.#isSending = false;
      await this.#recover(error);
      return;
    }
    this.#isSending = false;
    if (this.#text === contentMd && this.#state.maturity === maturity) this.#finish();
    else {
      this.#keepOnDevice();
      this.#saveSoon();
    }
  }

  /** Stops the timers. The text stays on the device. */
  stop(): void {
    this.#stopTimers();
  }

  #finish(): void {
    if (this.#afterwards !== undefined) {
      const text = this.#afterwards;
      this.#afterwards = undefined;
      this.#replaceText(text);
      void this.flush();
      return;
    }
    this.#keepBoth = false;
    void this.#parts.drafts.remove(this.#parts.section.id).catch(() => undefined);
    this.#set({ status: 'saved', problem: undefined });
  }

  async #recover(error: unknown): Promise<void> {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === 'CONFLICT_REVISION') {
      try {
        this.#catchUp(await this.#parts.fetchSection());
      } catch (problem) {
        await this.#recover(problem);
      }
    } else if (PASSING.has(error.code)) {
      this.#set({ status: 'offline' });
      this.#idleTimer = setTimeout(() => void this.flush(), RETRY_MS);
    } else {
      this.#set({ status: 'failed', problem: error.message });
    }
  }

  /** The section online is not the one this text was based on. */
  #catchUp(now: Online): void {
    const before = this.#online;
    const isUntouched = this.#text === before.contentMd;
    if (this.#state.maturity === before.maturity) this.#set({ maturity: now.maturity });
    if (now.contentMd === before.contentMd || now.contentMd === this.#text || isUntouched) {
      // Only one side changed the text, or an answer to an earlier save got lost.
      this.#online = now;
      if (isUntouched) this.#replaceText(now.contentMd);
      this.#saveSoon();
      return;
    }
    // The device still says what this text was based on, so a reload asks again.
    this.#theirs = now;
    this.#set({ status: 'conflict', theirs: now.contentMd });
  }

  #replaceText(text: string): void {
    if (text === this.#text) return;
    this.#text = text;
    this.#keepOnDevice();
    this.#set({ edition: this.#state.edition + 1 });
  }

  #keepOnDevice(): void {
    const { id } = this.#parts.section;
    const { contentMd: baseMd, revision: baseRevision } = this.#online;
    this.#parts.drafts.write({ sectionId: id, contentMd: this.#text, baseMd, baseRevision }).then(
      () => {
        this.#set({ onDevice: true });
      },
      () => {
        this.#set({ onDevice: false });
      },
    );
  }

  #saveSoon(): void {
    if (this.#state.status === 'conflict') return;
    if (this.#state.status !== 'offline') this.#set({ status: 'saving' });
    clearTimeout(this.#idleTimer);
    const save = () => void this.flush();
    this.#idleTimer = setTimeout(save, IDLE_MS);
    this.#latestTimer ??= setTimeout(save, LONGEST_WAIT_MS);
  }

  #stopTimers(): void {
    clearTimeout(this.#idleTimer);
    clearTimeout(this.#latestTimer);
    this.#latestTimer = undefined;
  }

  #set(change: { [Key in keyof SyncState]?: SyncState[Key] | undefined }): void {
    const next = { ...this.#state, ...change } as SyncState;
    if (
      Object.keys(change).every((key) => Reflect.get(next, key) === Reflect.get(this.#state, key))
    )
      return;
    this.#state = next;
    for (const listener of this.#listeners) listener();
  }
}
