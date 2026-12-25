import { parse } from 'csv-parse/sync';
import exifr from 'exifr';
import decodeHeic from 'heic-decode';
import sharp from 'sharp';
import { isPicture, type FileType } from '@studio/shared';
import { checkPdf } from './active-content.ts';
import { checkArchive } from './archive.ts';
import { Rejected } from './rejected.ts';

/** A picture larger than this would not fit in memory once it is opened. */
const MAX_PIXELS = 60_000_000;
const SMALL_PICTURE_PX = 900;
const PREVIEW_ROWS = 8;
const PREVIEW_COLUMNS = 8;
const PREVIEW_CELL = 60;
const PREVIEW_TEXT = 280;

/** What the board shows of a file without opening it (FR-EVD-008). */
export type Preview =
  | { kind: 'table'; header: string[]; rows: string[][]; rowCount: number; columnCount: number }
  | { kind: 'text'; start: string }
  | { kind: 'picture'; width: number; height: number };

export interface CheckedFile {
  bytes: Buffer;
  type: FileType;
  contentType: string;
  preview: Preview | null;
  /** A small copy of a picture, for the board. */
  small: Buffer | null;
  geo: { latitude: number; longitude: number } | null;
}

const CONTENT_TYPE: Record<FileType, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  r: 'text/plain; charset=utf-8',
  rmd: 'text/plain; charset=utf-8',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  heic: 'image/heic',
  zip: 'application/zip',
};

const startsWith = (bytes: Buffer, mark: string, at = 0) =>
  bytes.toString('latin1', at, at + mark.length) === mark;

const HAS_START: Partial<Record<FileType, (bytes: Buffer) => boolean>> = {
  pdf: (bytes) => startsWith(bytes, '%PDF-'),
  png: (bytes) => startsWith(bytes, '\u0089PNG\r\n\u001a\n'),
  jpg: (bytes) => startsWith(bytes, '\u00ff\u00d8\u00ff'),
  heic: (bytes) => /^ftyp(heic|heix|hevc|hevx|mif1|msf1)$/.test(bytes.toString('latin1', 4, 12)),
  zip: (bytes) => startsWith(bytes, 'PK'),
  docx: (bytes) => startsWith(bytes, 'PK'),
  xlsx: (bytes) => startsWith(bytes, 'PK'),
  pptx: (bytes) => startsWith(bytes, 'PK'),
};

/** Text has no mark at its start, so all of it has to be readable. */
function readText(bytes: Buffer): string {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Rejected('not_utf8');
  }
  // eslint-disable-next-line no-control-regex -- these are what tells other files from text
  if (/[\u0000-\u0008\u000e-\u001a\u001c-\u001f]/.test(text)) throw new Rejected('wrong_content');
  if (/^\s*<(!doctype|html|svg|script|\?xml)/i.test(text)) throw new Rejected('wrong_content');
  return text;
}

function tableOf(text: string): Preview {
  // Spreadsheets save with a semicolon where the comma is used in numbers.
  const [firstLine = ''] = text.split('\n', 1);
  const delimiter = [',', ';', '\t'].reduce((best, mark) =>
    firstLine.split(mark).length > firstLine.split(best).length ? mark : best,
  );
  let rows: string[][];
  try {
    rows = parse(text, {
      delimiter,
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
    });
  } catch {
    throw new Rejected('unreadable');
  }
  const short = (row: string[]) =>
    row.slice(0, PREVIEW_COLUMNS).map((cell) => cell.slice(0, PREVIEW_CELL));
  const [header = [], ...rest] = rows;
  return {
    kind: 'table',
    header: short(header),
    rows: rest.slice(0, PREVIEW_ROWS).map(short),
    rowCount: rest.length,
    columnCount: header.length,
  };
}

async function openPicture(bytes: Buffer, type: FileType) {
  if (type !== 'heic') return sharp(bytes, { limitInputPixels: MAX_PIXELS });
  const images = await decodeHeic.all({ buffer: bytes });
  try {
    const [first] = images;
    if (!first || first.width * first.height > MAX_PIXELS) throw new Rejected('too_large');
    const { width, height, data } = await first.decode();
    return sharp(data, { raw: { width, height, channels: 4 } });
  } finally {
    images.dispose();
  }
}

/** Where the photo was taken, if the camera wrote that down. */
async function placeOf(bytes: Buffer): Promise<CheckedFile['geo']> {
  // The reader does not find this part by itself in every HEIC file.
  const exif = ['MM', 'II']
    .map((order) => bytes.indexOf(`Exif\0\0${order}`, 0, 'latin1'))
    .find((at) => at >= 0);
  if (exif === undefined) return null;
  const place = await exifr.gps(bytes.subarray(exif + 6)).catch(() => undefined);
  if (!place || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) return null;
  return { latitude: place.latitude, longitude: place.longitude };
}

/** Draws the picture again, which leaves behind everything that was hidden in the file. */
async function checkPicture(bytes: Buffer, type: FileType, keepLocation: boolean) {
  try {
    const picture = (await openPicture(bytes, type)).autoOrient();
    const png = type === 'png';
    const again = png ? picture.clone().png() : picture.clone().jpeg({ quality: 90 });
    const { data, info } = await again.toBuffer({ resolveWithObject: true });
    const small = await picture
      .clone()
      .resize({
        width: SMALL_PICTURE_PX,
        height: SMALL_PICTURE_PX,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 78 })
      .toBuffer();
    return {
      bytes: data,
      // Browsers other than Safari cannot show HEIC.
      type: png ? ('png' as const) : ('jpg' as const),
      small,
      preview: { kind: 'picture', width: info.width, height: info.height } as const,
      geo: keepLocation ? await placeOf(bytes) : null,
    };
  } catch (error) {
    throw error instanceof Rejected ? error : new Rejected('unreadable');
  }
}

/**
 * Makes sure that a file is what its name says, and safe to keep (TDB 5.5). Throws `Rejected`
 * when it is not.
 */
export async function checkFile(
  bytes: Buffer,
  type: FileType,
  { keepLocation }: { keepLocation: boolean },
): Promise<CheckedFile> {
  const same = {
    bytes,
    type,
    contentType: CONTENT_TYPE[type],
    preview: null,
    small: null,
    geo: null,
  };
  const hasStart = HAS_START[type];
  if (hasStart) {
    if (!hasStart(bytes)) throw new Rejected('wrong_content');
    if (isPicture(type)) {
      const picture = await checkPicture(bytes, type, keepLocation);
      return { ...picture, contentType: CONTENT_TYPE[picture.type] };
    }
    if (type === 'zip' || type === 'docx' || type === 'xlsx' || type === 'pptx') {
      await checkArchive(bytes, type);
    }
    if (type === 'pdf') checkPdf(bytes);
    return same;
  }
  const text = readText(bytes);
  const preview =
    type === 'csv'
      ? tableOf(text)
      : ({ kind: 'text', start: text.trim().slice(0, PREVIEW_TEXT) } as const);
  return { ...same, preview };
}
