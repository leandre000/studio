import type { FileType } from './evidence.ts';

/** What staff can give to a module (FR-EVD-012). */
export const RESOURCE_KINDS = ['slides', 'handout', 'dataset', 'other'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** The most the database and storage allow. A setting can make it less. */
export const MAX_RESOURCE_MB = 50;

/** What opens on a page of the studio. Everything else is saved as a file. */
export const opensHere = (type: FileType): boolean => type === 'pdf';
