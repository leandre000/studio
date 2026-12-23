import type { FileType, Rejection } from '@studio/shared';
import type { Logger } from 'pino';
import { newId } from '../ids.ts';
import { JobLoop } from '../job-loop.ts';
import { checkFile, type CheckedFile } from './file-check.ts';
import { Rejected } from './rejected.ts';
import type { MalwareScanner } from './scanner.ts';
import type { FileStorage } from './storage.ts';

const MAX_ATTEMPTS = 5;
/** Longer than a check can take, so that nobody else starts on the same file. */
const CLAIM_MINUTES = 5;

export interface WaitingFile {
  id: string;
  file_type: FileType;
  size_bytes: string;
  storage_key: string;
  check_attempts: number;
  keep_location: boolean;
}

/** Files of one kind that wait for their check, such as evidence. */
export interface FileQueue {
  /** Takes the next one, and leaves it to us for some minutes. */
  claim: (minutes: number) => Promise<WaitingFile | undefined>;
  tryAgainIn: (id: string, seconds: number) => Promise<void>;
  accept: (id: string, key: string, file: CheckedFile, scanned: boolean) => Promise<void>;
  reject: (id: string, reason: Rejection) => Promise<void>;
  /** How long until the next one is due, or null when nothing waits. */
  msUntilNext: () => Promise<number | null>;
}

interface Parts {
  queues: FileQueue[];
  logger: Logger;
  storage: FileStorage | undefined;
  scanner: MalwareScanner | undefined;
}

export const smallKey = (key: string): string => `${key}-small`;

/** Checks uploaded files, before anyone else can see them (TDB 2.3 B). */
export class FileChecker extends JobLoop {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    super('checking files', parts.logger);
    this.#parts = parts;
  }

  protected get canRun(): boolean {
    return this.#parts.storage !== undefined;
  }

  protected async doNext(): Promise<boolean> {
    const { queues, storage } = this.#parts;
    if (!storage) return false;
    let found = false;
    for (const queue of queues) {
      const file = await queue.claim(CLAIM_MINUTES);
      if (!file) continue;
      found = true;
      await this.#decide(queue, file, storage);
    }
    return found;
  }

  protected async msUntilNext(): Promise<number | null> {
    const waits = await Promise.all(this.#parts.queues.map((queue) => queue.msUntilNext()));
    const due = waits.filter((wait) => wait !== null);
    return due.length > 0 ? Math.min(...due) : null;
  }

  async #decide(queue: FileQueue, file: WaitingFile, storage: FileStorage): Promise<void> {
    const { logger } = this.#parts;
    const { id } = file;
    try {
      await this.#check(queue, file, storage);
    } catch (error) {
      if (error instanceof Rejected) {
        await queue.reject(id, error.reason);
      } else if (file.check_attempts >= MAX_ATTEMPTS) {
        logger.error({ err: error, fileId: id }, 'gave up checking a file');
        await queue.reject(id, 'check_failed');
      } else {
        logger.warn({ err: error, fileId: id }, 'could not check a file yet');
        await queue.tryAgainIn(id, file.check_attempts * 15);
        return;
      }
    }
    // What was sent is not needed any more, whatever came out.
    await storage.remove(file.storage_key).catch((error: unknown) => {
      logger.warn({ err: error, fileId: id }, 'could not remove an upload');
    });
  }

  async #check(queue: FileQueue, waiting: WaitingFile, storage: FileStorage): Promise<void> {
    // The size first, so that a file that is too large is never loaded.
    const size = await storage.size(waiting.storage_key);
    const promised = Number(waiting.size_bytes);
    if (size === null || size < promised) throw new Rejected('missing');
    if (size > promised) throw new Rejected('too_large');
    const sent = await storage.read(waiting.storage_key);

    const { scanner } = this.#parts;
    if (scanner && !(await scanner.isClean(sent))) throw new Rejected('malware');
    const file = await checkFile(sent, waiting.file_type, {
      keepLocation: waiting.keep_location,
    });

    // Under a new key: the upload link could still replace what is under the old one.
    const key = `files/${newId()}`;
    await storage.write(key, file.bytes, file.contentType);
    if (file.small) await storage.write(smallKey(key), file.small, 'image/webp');
    try {
      await queue.accept(waiting.id, key, file, scanner !== undefined);
    } catch (error) {
      // Nothing points at them, for example because the person was erased a moment ago.
      await Promise.all([storage.remove(key), storage.remove(smallKey(key))]);
      throw error;
    }
  }
}
