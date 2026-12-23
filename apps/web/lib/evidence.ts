import {
  fileTypeOf,
  isPicture,
  MAX_EVIDENCE_BYTES,
  type ArtifactStatus,
  type CourseCode,
  type CoverageState,
  type FileType,
  type Rejection,
  type VersionState,
} from '@studio/shared';
import { ApiError, callApi } from './api.ts';
import { countOf } from './courses.ts';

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
}

export interface Board {
  uploadsOpen: boolean;
  testDataOnly: boolean;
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

interface Slot {
  id: string;
  url: string;
}
const about = (file: File) => ({ name: file.name, size: file.size });

export const startEvidence = (file: File, details: EvidenceDetails, keepLocation: boolean) =>
  callApi<Slot>('POST', '/artifacts/upload-slot', { ...details, keepLocation, file: about(file) });

export const startReplacement = (id: string, file: File) =>
  callApi<Slot>('PUT', `/artifacts/${id}`, { file: about(file) });

/** Sends the file straight to storage, then asks for it to be checked. */
export async function sendFile(
  { id, url }: Slot,
  file: File,
  onProgress: (sent: number) => void,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    // `fetch` cannot say how much has been sent.
    const request = new XMLHttpRequest();
    request.upload.onprogress = ({ loaded }) => {
      onProgress(loaded);
    };
    request.onload = () => {
      if (request.status < 300) resolve();
      else reject(new ApiError());
    };
    request.onerror = () => {
      reject(new ApiError());
    };
    request.open('PUT', url);
    // Without a type, or the browser would add one that is not part of the signed link.
    request.send(new Blob([file]));
  });
  await callApi('POST', `/artifacts/${id}/confirm`);
}

/** Says at once what the API would refuse. */
export function problemWith(file: File): string | undefined {
  if (!fileTypeOf(file.name)) {
    return `${file.name} is a type of file we cannot take. Photos, CSV, Excel, R, PDF, Word, PowerPoint, text and ZIP files are fine.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  if (file.size > MAX_EVIDENCE_BYTES) return `${file.name} is larger than 25 MB.`;
  return undefined;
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
  unsafe_archive: 'The ZIP file has something in it that we cannot take, or too much.',
  malware: 'Our scanner found something harmful in the file, so nobody can open it.',
  check_failed: 'We could not check the file. Send it again.',
};

const KINDS: Record<FileType, string> = {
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

export const megabytes = (bytes: number): string => (bytes / 1024 / 1024).toFixed(1);
