import type {
  CourseCode,
  FileType,
  Rejection,
  ResourceKind,
  Scanning,
  VersionState,
} from '@studio/shared';
import { callApi } from './api.ts';
import { KINDS, megabytes, REJECTED } from './evidence.ts';
import { putFile, type Slot } from './files.ts';

/** Slides, a handout or data that staff gave to a module. */
export interface Resource {
  id: string;
  title: string;
  kind: ResourceKind;
  fileType: FileType;
  size: number;
  state: VersionState;
  rejectedReason: Rejection | null;
  courseCode: CourseCode;
  /** Set when the module belongs to a version that new students no longer start on. */
  earlierVersion: number | null;
  moduleId: string;
  moduleTitle: string;
  modulePosition: number;
  canRemove: boolean;
}

/** What staff read where nothing scans their files. */
export const NOT_SCANNED: Record<Exclude<Scanning, 'on'>, string> = {
  test_data: 'Test data only. Files are not scanned here yet, so please add nothing real.',
  safe_files:
    'Files are not scanned for malware yet. Please add only what you or RCIL made, from a computer that you trust.',
};

export interface Resources {
  uploadsOpen: boolean;
  scanning: Scanning;
  maxMegabytes: number;
  resources: Resource[];
}

export const getResources = () => callApi<Resources>('GET', '/resources');

export const KIND_NAMES: Record<ResourceKind, string> = {
  slides: 'Slides',
  handout: 'Handout',
  dataset: 'Data',
  other: 'Other',
};

const GIGABYTE = 1024 ** 3;
/** Such as "12 KB", "3.4 MB" or "1.2 GB". */
export function sizeText(bytes: number): string {
  if (bytes < 100_000) return `${Math.ceil(bytes / 1024)} KB`;
  return bytes < GIGABYTE ? `${megabytes(bytes)} MB` : `${(bytes / GIGABYTE).toFixed(1)} GB`;
}

/** Such as "Handout, PDF, 1.2 MB". */
export const aboutFile = ({
  kind,
  fileType,
  size,
}: Pick<Resource, 'kind' | 'fileType' | 'size'>): string => {
  const parts = [kind === 'other' ? '' : KIND_NAMES[kind], KINDS[fileType]];
  return [...new Set(parts.filter(Boolean)), sizeText(size)].join(', ');
};

/** What a member of staff needs to know about a file that others cannot see yet. */
export function stateOf(
  { state, rejectedReason }: Pick<Resource, 'state' | 'rejectedReason'>,
  percent: number | undefined,
  readers: 'Students' | 'Staff',
): string {
  if (percent !== undefined) return `Sending, ${percent}%`;
  if (state === 'ready') return `${readers} can open it`;
  if (state === 'checking') return 'Being checked';
  if (rejectedReason) return REJECTED[rejectedReason];
  return 'The upload did not finish. Remove it, and add it again.';
}

export const placeOf = ({ modulePosition, moduleTitle }: Resource): string =>
  `Module ${modulePosition}, ${moduleTitle}`;

export const linkToResource = async (id: string, show = false): Promise<string> => {
  const path = `/resources/${id}/download-url${show ? '?show=true' : ''}`;
  return (await callApi<{ url: string }>('GET', path)).url;
};

export const removeResource = (id: string) => callApi('DELETE', `/resources/${id}`);

export interface ResourceDetails {
  title: string;
  kind: ResourceKind;
  /** The module of a course, or a track for staff. */
  place: { moduleId: string } | { trackId: string };
}

export const startResource = (file: File, { place, ...details }: ResourceDetails) =>
  callApi<Slot>('POST', '/resources/upload-slot', {
    ...details,
    ...place,
    file: { name: file.name, size: file.size },
  });

export async function sendResource(
  slot: Slot,
  file: File,
  onProgress: (sent: number) => void,
): Promise<void> {
  await putFile(slot, file, onProgress);
  await callApi('POST', `/resources/${slot.id}/confirm`);
}
