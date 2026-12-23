import type { Logger } from 'pino';

/**
 * Works through a queue in the database. It looks when it is woken, and when something is due
 * again, not all the time: a free-plan database has to be able to sleep.
 */
export abstract class JobLoop {
  readonly #name: string;
  readonly #logger: Logger;
  #running: Promise<void> | undefined;
  #wokenAgain = false;
  #stopped = false;
  #timer: NodeJS.Timeout | undefined;

  constructor(name: string, logger: Logger) {
    this.#name = name;
    this.#logger = logger;
  }

  /** Takes and finishes one job. Returns whether there was one. */
  protected abstract doNext(): Promise<boolean>;
  /** How long until the next one is due, or null when nothing waits. */
  protected abstract msUntilNext(): Promise<number | null>;
  /** Without what it needs, jobs stay in the queue. */
  protected abstract readonly canRun: boolean;

  /** Returns at once. Safe to call at any time, as often as you like. */
  wake(): void {
    if (this.#stopped || !this.canRun) return;
    if (this.#running) {
      this.#wokenAgain = true;
      return;
    }
    clearTimeout(this.#timer);
    this.#running = this.#doAllDue()
      .catch((error: unknown) => {
        this.#logger.error({ err: error }, `${this.#name} stopped`);
        this.#wakeIn(60_000);
      })
      .finally(() => {
        this.#running = undefined;
        if (this.#wokenAgain) {
          this.#wokenAgain = false;
          this.wake();
        }
      });
  }

  /** Resolves once nothing is being done. */
  async idle(): Promise<void> {
    while (this.#running) await this.#running;
  }

  /** Finishes the job it is doing, then does no more. */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearTimeout(this.#timer);
    await this.#running;
  }

  #wakeIn(delay: number): void {
    if (this.#stopped) return;
    this.#timer = setTimeout(() => {
      this.wake();
    }, delay).unref();
  }

  async #doAllDue(): Promise<void> {
    while (!this.#stopped && (await this.doNext()));
    const wait = await this.msUntilNext();
    if (wait !== null) this.#wakeIn(Math.max(wait, 1_000));
  }
}
