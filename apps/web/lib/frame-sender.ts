/** The class screen follows within two seconds, and a phone sends no more than it has to. */
const EVERY_MS = 1_000;
const AFTER_TROUBLE_MS = 5_000;

/** Sends what somebody writes while the class screen shows it, and nothing at any other time. */
export class FrameSender {
  readonly #send: (text: string) => Promise<unknown>;
  readonly #read: () => string;
  #isShown = false;
  #isResting = false;
  #isDue = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(send: (text: string) => Promise<unknown>, read: () => string) {
    this.#send = send;
    this.#read = read;
  }

  start(): void {
    if (this.#isShown) return;
    this.#isShown = true;
    this.changed();
  }

  stop(): void {
    this.#isShown = false;
    this.#isDue = false;
  }

  /** The text is not what it was. */
  changed(): void {
    if (!this.#isShown) return;
    this.#isDue = true;
    if (!this.#isResting) void this.#sendNow();
  }

  async #sendNow(): Promise<void> {
    this.#isDue = false;
    this.#isResting = true;
    let rest = EVERY_MS;
    try {
      await this.#send(this.#read());
    } catch {
      rest = AFTER_TROUBLE_MS;
      this.#isDue = this.#isShown;
    }
    this.#timer = setTimeout(() => {
      this.#isResting = false;
      if (this.#isDue && this.#isShown) void this.#sendNow();
    }, rest);
  }

  /** For good. */
  end(): void {
    this.stop();
    clearTimeout(this.#timer);
  }
}
