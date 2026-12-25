import { fileTypeOf, studentsMayAdd, type FileType, type Scanning } from '@studio/shared';
import { Problem } from '../problem.ts';
import type { MalwareScanner } from './scanner.ts';
import type { FileStorage } from './storage.ts';

interface Parts {
  storage: FileStorage | undefined;
  scanner: MalwareScanner | undefined;
  /** What to do without a scanner. When neither is set, no file comes in. */
  testDataOnly: boolean;
  safeFilesOnly: boolean;
  /** Tells the job that checks files to look. */
  checkFiles: () => void;
}

/** What evidence and teaching files have in common: how a file gets in, and out again. */
export class Uploads {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  /** Uploads need a place for the files, and a scanner or a rule for doing without one. */
  get areOpen(): boolean {
    const { storage, scanner, testDataOnly, safeFilesOnly } = this.#parts;
    return storage !== undefined && (scanner !== undefined || testDataOnly || safeFilesOnly);
  }

  get scanning(): Scanning {
    const { testDataOnly, scanner } = this.#parts;
    if (testDataOnly) return 'test_data';
    return scanner ? 'on' : 'safe_files';
  }

  get storage(): FileStorage | undefined {
    return this.#parts.storage;
  }

  check(): void {
    this.#parts.checkFiles();
  }

  async expectOpen(): Promise<void> {
    const { scanner } = this.#parts;
    if (!this.areOpen || (scanner && !(await scanner.answers()))) {
      throw new Problem('FEATURE_DISABLED', {
        detail: 'Files cannot be uploaded right now. Please try again later',
      });
    }
  }

  typeOf(name: string): FileType {
    const type = fileTypeOf(name);
    if (!type) {
      throw new Problem('FILE_REJECTED', { detail: 'This type of file is not accepted' });
    }
    return type;
  }

  /** The same for students, who add fewer types while nothing scans them. */
  studentTypeOf(name: string): FileType {
    const type = this.typeOf(name);
    if (!studentsMayAdd(type, this.scanning)) {
      throw new Problem('FILE_REJECTED', {
        detail: 'ZIP files are not accepted for now. Add the files one by one',
      });
    }
    return type;
  }

  async linkFor(key: string, size: number): Promise<{ url: string; expiresAt: string }> {
    const { url, expiresAt } = await this.#mustHaveStorage().uploadLink(key, size);
    return { url, expiresAt: expiresAt.toISOString() };
  }

  /** The name somebody gave the file, with the ending of what it is now. */
  async downloadLink(
    {
      storage_key,
      file_name,
      file_type,
    }: Record<'storage_key' | 'file_name' | 'file_type', string>,
    show = false,
  ): Promise<string> {
    const name = `${file_name.replace(/\.[^.]*$/, '')}.${file_type}`;
    return this.#mustHaveStorage().downloadLink(storage_key, name, show);
  }

  #mustHaveStorage(): FileStorage {
    const { storage } = this.#parts;
    if (!storage) throw new Problem('FEATURE_DISABLED');
    return storage;
  }
}
