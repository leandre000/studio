import { ApiError } from './api.ts';

export type DraftState =
  | { status: 'saved' | 'saving' | 'offline' }
  /** It cannot be saved as it is. */
  | { status: 'failed' | 'conflict'; problem: string };

const PAUSE_MS = 1_000;
const RETRY_MS = 5_000;

/** Saves a draft a moment after each change, one request at a time, always as a whole. */
export class DraftSaver<T> {
  readonly #save: (revision: number, content: T) => Promise<{ revision: number }>;
  readonly #listeners = new Set<() => void>();
  #revision: number;
  #saved: T;
  #latest: T;
  #state: DraftState = { status: 'saved' };
  #timer: ReturnType<typeof setTimeout> | undefined;
  #running: Promise<void> | undefined;

  constructor(
    revision: number,
    content: T,
    save: (revision: number, content: T) => Promise<{ revision: number }>,
  ) {
    this.#revision = revision;
    this.#saved = content;
    this.#latest = content;
    this.#save = save;
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  readonly getState = (): DraftState => this.#state;

  get revision(): number {
    return this.#revision;
  }

  change(content: T): void {
    this.#latest = content;
    // Whoever has an older copy must not write over a newer one, however long they go on.
    if (this.#state.status === 'conflict') return;
    this.#set({ status: 'saving' });
    this.#later(PAUSE_MS);
  }

  /** Saves what is left now. The answer is whether everything is safe. */
  async flush(): Promise<boolean> {
    clearTimeout(this.#timer);
    if (this.#state.status !== 'conflict') {
      await (this.#running ??= this.#run().finally(() => {
        this.#running = undefined;
      }));
    }
    return this.#state.status === 'saved';
  }

  async #run(): Promise<void> {
    while (this.#latest !== this.#saved) {
      const content = this.#latest;
      try {
        const { revision } = await this.#save(this.#revision, content);
        this.#revision = revision;
        this.#saved = content;
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (error.code === 'UNREACHABLE' || error.code === 'RATE_LIMITED') {
          this.#set({ status: 'offline' });
          this.#later(RETRY_MS);
        } else {
          this.#set({
            status: error.code === 'CONFLICT_REVISION' ? 'conflict' : 'failed',
            problem: error.message,
          });
        }
        return;
      }
    }
    this.#set({ status: 'saved' });
  }

  #later(ms: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.flush(), ms);
  }

  #set(state: DraftState): void {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }
}
