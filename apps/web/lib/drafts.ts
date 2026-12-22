import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

/** Writing that is on this device and may not be online yet. */
export interface Draft {
  sectionId: string;
  contentMd: string;
  /** The text online that this was written on top of, and its revision. */
  baseMd: string;
  baseRevision: number;
}

export interface DraftStore {
  read: (sectionId: string) => Promise<Draft | undefined>;
  write: (draft: Draft) => Promise<void>;
  remove: (sectionId: string) => Promise<void>;
}

interface Schema extends DBSchema {
  drafts: { key: string; value: Draft };
}

let opened: Promise<IDBPDatabase<Schema>> | undefined;
const open = () =>
  (opened ??= openDB<Schema>('studio', 1, {
    upgrade: (database) => {
      database.createObjectStore('drafts', { keyPath: 'sectionId' });
    },
  }));

export const deviceDrafts: DraftStore = {
  read: async (sectionId) => (await open()).get('drafts', sectionId),
  write: async (draft) => {
    await (await open()).put('drafts', draft);
  },
  remove: async (sectionId) => {
    await (await open()).delete('drafts', sectionId);
  },
};
