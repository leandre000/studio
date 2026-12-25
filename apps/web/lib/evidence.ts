import {
  fileTypeOf,
  isPicture,
  MAX_EVIDENCE_BYTES,
  studentsMayAdd,
  type ArtifactStatus,
  type CourseCode,
  type CoverageState,
  type FileType,
  type Rejection,
  type Scanning,
  type VersionState,
} from '@studio/shared';
import { callApi } from './api.ts';
import { countOf } from './courses.ts';
import { putFile, type Slot } from './files.ts';

export interface EvidenceVersion {
  versionNo: number;
  fileName: string;
  fileType: FileType;
  size: number;
  state: VersionState;
  rejectedReason: Rejection | null;
  createdAt: string;
}

type Preview =
  | { kind: 'table'; header: string[]; rows: string[][]; rowCount: number; columnCount: number }
  | { kind: 'text'; start: string }
  | { kind: 'picture'; width: number; height: number };

export interface Evidence {
  id: string;
  courseCode: CourseCode;
  title: string;
  description: string;
  capturedOn: string | null;
  hasLocation: boolean;
  status: ArtifactStatus;
  verifiedVersion: number | null;
  current: EvidenceVersion;
  next: EvidenceVersion | null;
  preview: Preview | null;
  pictureUrl: string | null;
  outcomes: { id: string; code: string; title: string }[];
  isOpenToClassmates: boolean;
}

export interface Board {
  uploadsOpen: boolean;
  scanning: Scanning;
  artifacts: Evidence[];
}

export interface CoveredOutcome {
  id: string;
  code: string;
  title: string;
  moduleTitle: string;
  required: boolean;
  state: CoverageState;
  evidenceCount: number;
}

export interface EvidenceDetails {
  title: string;
  description: string;
  capturedOn: string | null;
  outcomeIds: string[];
}

export const getBoard = () => callApi<Board>('GET', '/artifacts');

const FRESH_MS = 5 * 60_000;
let recent: { at: number; board: Promise<Board> } | undefined;
/** The board for several places at once. Links to its pictures expire, so not for long. */
export function getBoardSoon(): Promise<Board> {
  if (!recent || Date.now() - recent.at > FRESH_MS) {
    const board = getBoard();
    recent = { at: Date.now(), board };
    board.catch(() => {
      recent = undefined;
    });
  }
  return recent.board;
}
/** Something was added since. */
export const forgetBoard = (): void => {
  recent = undefined;
};

export const getCoverage = (course: string) =>
  callApi<{ outcomes: CoveredOutcome[] }>(
    'GET',
    `/outcomes/coverage?course=${encodeURIComponent(course)}`,
  );

export const getVersions = (id: string) =>
  callApi<{ versions: EvidenceVersion[] }>('GET', `/artifacts/${id}`);

export const describeEvidence = (id: string, details: EvidenceDetails) =>
  callApi('PATCH', `/artifacts/${id}`, details);

export const removeEvidence = (id: string) => callApi('DELETE', `/artifacts/${id}`);

export async function downloadEvidence(id: string, versionNo: number): Promise<void> {
  const { url } = await callApi<{ url: string }>(
    'GET',
    `/artifacts/${id}/download-url?version=${versionNo}`,
  );
  location.assign(url);
}

const about = (file: File) => ({ name: file.name, size: file.size });

export const startEvidence = (file: File, details: EvidenceDetails, keepLocation: boolean) =>
  callApi<Slot>('POST', '/artifacts/upload-slot', { ...details, keepLocation, file: about(file) });

export const startReplacement = (id: string, file: File) =>
  callApi<Slot>('PUT', `/artifacts/${id}`, { file: about(file) });

export async function sendEvidence(
  slot: Slot,
  file: File,
  onProgress: (sent: number) => void,
): Promise<void> {
  await putFile(slot, file, onProgress);
  await callApi('POST', `/artifacts/${slot.id}/confirm`);
}

const MEGABYTE = 1024 * 1024;

/** Says at once what the API would refuse. */
export function problemWith(file: File, maxMegabytes = MAX_EVIDENCE_BYTES / MEGABYTE) {
  if (!fileTypeOf(file.name)) {
    return `${file.name} is a type of file we cannot take. Photos, CSV, Excel, R, PDF, Word, PowerPoint, text and ZIP files are fine.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  if (file.size > maxMegabytes * MEGABYTE) {
    return `${file.name} is larger than ${maxMegabytes} MB.`;
  }
  return undefined;
}

/** The same for a student's evidence, which can be fewer types of files. */
export function problemWithEvidence(file: File, scanning: Scanning) {
  const type = fileTypeOf(file.name);
  if (scanning === 'safe_files' && !(type && studentsMayAdd(type, scanning))) {
    return `${file.name} is a type of file we cannot take. Photos, CSV, Excel, R, PDF, Word, PowerPoint and text files are fine.`;
  }
  return problemWith(file);
}

export const isPhoto = (file: File): boolean => {
  const type = fileTypeOf(file.name);
  return type !== undefined && isPicture(type);
};

export const REJECTED: Record<Rejection, string> = {
  missing: 'The file did not arrive in full. Send it again.',
  too_large: 'The file is larger than it should be. Send it again.',
  wrong_content: 'What is in the file does not match its name. Save it again in the right format.',
  not_utf8: 'Some letters cannot be read. Save the file again as UTF-8 text.',
  unreadable: 'The file cannot be opened. It may be damaged.',
  macros: 'The file has macros in it. Save it without them.',
  active_content:
    'The file has something in it that can run, such as a script or another file. Print it to a new PDF and add that.',
  unsafe_archive: 'The ZIP file has something in it that we cannot take, or too much.',
  malware: 'Our scanner found something harmful in the file, so nobody can open it.',
  check_failed: 'We could not check the file. Send it again.',
};

export const KINDS: Record<FileType, string> = {
  csv: 'Data',
  xlsx: 'Spreadsheet',
  r: 'R script',
  rmd: 'R notebook',
  pdf: 'PDF',
  docx: 'Document',
  pptx: 'Slides',
  txt: 'Note',
  md: 'Note',
  png: 'Picture',
  jpg: 'Photo',
  heic: 'Photo',
  zip: 'ZIP file',
};

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** One line about a piece of evidence, such as "Photo, 18 November. Supports Outcome 1.3." */
export function captionOf(evidence: Evidence): string {
  const { current, capturedOn, preview, outcomes, hasLocation } = evidence;
  const kind =
    preview?.kind === 'table'
      ? `${countOf(preview.rowCount, 'row')}, ${countOf(preview.columnCount, 'column')}`
      : KINDS[current.fileType];
  const day = capturedOn ? `, ${DAY.format(new Date(capturedOn))}` : '';
  const codes = outcomes.map(({ code }) => code).join(', ');
  const supports = `Supports ${outcomes.length === 1 ? 'Outcome' : 'Outcomes'} ${codes}.`;
  return `${kind}${day}. ${supports}${hasLocation ? ' Location kept by your choice.' : ''}`;
}

export const megabytes = (bytes: number): string => (bytes / MEGABYTE).toFixed(1);
