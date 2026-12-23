import { once } from 'node:events';
import { connect } from 'node:net';

const WAIT_MS = 60_000;
const PORT = 3310;

/** Asks our own ClamAV whether a file is malware. Nothing goes to a public service (FR-EVD-005). */
export class MalwareScanner {
  readonly #host: string;
  readonly #port: number;

  /** `host` or `host:port`. */
  constructor(address: string) {
    const [host = '', port] = address.split(':');
    this.#host = host;
    this.#port = port ? Number(port) : PORT;
  }

  async answers(): Promise<boolean> {
    return this.#ask([Buffer.from('zPING\0')], 3_000).then(
      (answer) => answer === 'PONG',
      () => false,
    );
  }

  /** Throws when the scanner cannot say, so that a file never passes without an answer. */
  async isClean(bytes: Buffer): Promise<boolean> {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    const answer = await this.#ask(
      [Buffer.from('zINSTREAM\0'), size, bytes, Buffer.alloc(4)],
      WAIT_MS,
    );
    if (answer === 'stream: OK') return true;
    if (answer.endsWith(' FOUND')) return false;
    throw new Error('The malware scanner could not check a file');
  }

  async #ask(parts: Buffer[], wait: number): Promise<string> {
    const signal = AbortSignal.timeout(wait);
    const socket = connect({ host: this.#host, port: this.#port, signal });
    try {
      await once(socket, 'connect', { signal });
      socket.write(Buffer.concat(parts));
      let answer = '';
      for await (const chunk of socket as AsyncIterable<Buffer>) answer += chunk.toString();
      return answer.replaceAll('\0', '').trim();
    } finally {
      socket.destroy();
    }
  }
}
