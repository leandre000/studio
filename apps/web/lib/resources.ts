import type { CourseCode, FileType, Rejection, ResourceKind, VersionState } from '@studio/shared';
import { callApi } from './api.ts';
import { KINDS, megabytes } from './evidence.ts';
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

export interface Resources {
  uploadsOpen: boolean;
  testDataOnly: boolean;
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

const sizeOf = (bytes: number) =>
  bytes < 100_000 ? `${Math.ceil(bytes / 1024)} KB` : `${megabytes(bytes)} MB`;

/** Such as "Handout, PDF, 1.2 MB". */
export const aboutFile = ({ kind, fileType, size }: Resource): string => {
  const parts = [kind === 'other' ? '' : KIND_NAMES[kind], KINDS[fileType]];
  return [...new Set(parts.filter(Boolean)), sizeOf(size)].join(', ');
};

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
  moduleId: string;
}

export const startResource = (file: File, details: ResourceDetails) =>
  callApi<Slot>('POST', '/resources/upload-slot', {
    ...details,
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
