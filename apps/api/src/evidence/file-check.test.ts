import { readFile } from 'node:fs/promises';
import type { FileType, Rejection } from '@studio/shared';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { zipOf } from '../../test/zip.ts';
import { checkFile } from './file-check.ts';
import { Rejected } from './rejected.ts';

const check = (bytes: Buffer | string, type: FileType, keepLocation = false) =>
  checkFile(Buffer.from(bytes), type, { keepLocation });
const reasonFor = async (bytes: Buffer | string, type: FileType): Promise<Rejection | 'accepted'> =>
  check(bytes, type).then(
    () => 'accepted',
    (error: unknown) => {
      if (error instanceof Rejected) return error.reason;
      throw error;
    },
  );
// eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of this test
const sample = (name: string) => readFile(new URL(`../../test/files/${name}`, import.meta.url));
const docx = { '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w/>' };

describe('[FR-EVD-004] text files', () => {
  it('accepts other languages, and shows the start', async () => {
    const note = 'Amazi yiyongereyeho cm 12. Déplacé la parcelle C-04.';
    expect((await check(note, 'md')).preview).toEqual({ kind: 'text', start: note });
  });

  it('refuses what is not text, or is a web page', async () => {
    for (const type of ['csv', 'r', 'rmd', 'txt', 'md'] as const) {
      expect(await reasonFor('a\u0000b', type)).toBe('wrong_content');
      expect(await reasonFor(Buffer.from([0x61, 0xff, 0xfe]), type)).toBe('not_utf8');
      expect(await reasonFor('<svg onload="alert(1)">', type)).toBe('wrong_content');
    }
  });

  it('[FR-EVD-008] shows the first rows of a table', async () => {
    const rows = Array.from({ length: 10 }, (_, n) => `B-${n},"Cyperus, papyrus",${n}`);
    const { preview } = await check(['plot,species,count', ...rows].join('\r\n'), 'csv');
    expect(preview).toMatchObject({
      kind: 'table',
      header: ['plot', 'species', 'count'],
      rowCount: 10,
      columnCount: 3,
    });
    expect(preview?.kind === 'table' && preview.rows).toHaveLength(8);
    expect((await check('plot;cover\nA;1,5', 'csv')).preview).toMatchObject({
      header: ['plot', 'cover'],
      rows: [['A', '1,5']],
    });
  });
});

describe('[FR-EVD-004] files that are not what their name says', () => {
  it('refuses them', async () => {
    const program = Buffer.from('MZ\u0090\u0000', 'latin1');
    for (const type of ['pdf', 'png', 'jpg', 'heic', 'zip', 'docx', 'xlsx', 'pptx'] as const) {
      expect(await reasonFor(program, type), type).toBe('wrong_content');
    }
    expect(await reasonFor(zipOf(docx), 'xlsx')).toBe('wrong_content');
    expect(await reasonFor(await sample('field.jpg'), 'png')).toBe('wrong_content');
  });

  it('refuses a picture that is only a start', async () => {
    const start = (await sample('field.jpg')).subarray(0, 40);
    expect(await reasonFor(start, 'jpg')).toBe('unreadable');
  });
});

describe('archives and documents', () => {
  it('accepts ordinary ones', async () => {
    expect(await reasonFor(zipOf(docx), 'docx')).toBe('accepted');
    expect(await reasonFor(zipOf({ 'plots/a.csv': 'a,b' }), 'zip')).toBe('accepted');
  });

  it('[FR-EVD-011] refuses macros', async () => {
    const withMacros = zipOf({ ...docx, 'word/vbaProject.bin': 'x' });
    expect(await reasonFor(withMacros, 'docx')).toBe('macros');
  });

  it('refuses programs, archives in archives, and names that lead elsewhere', async () => {
    for (const files of [
      { 'setup.exe': 'x' },
      { 'photo.jpg': 'MZ program' },
      { 'more.zip': 'x' },
      { 'page.html': 'x' },
    ]) {
      expect(await reasonFor(zipOf(files), 'zip'), Object.keys(files)[0]).toBe('unsafe_archive');
    }
    expect(await reasonFor(zipOf({ '../../etc/passwd': 'x' }), 'zip')).toBe('unreadable');
  });

  it('refuses archives that unpack to too much', async () => {
    const many = Object.fromEntries(Array.from({ length: 201 }, (_, n) => [`${n}.txt`, 'x']));
    expect(await reasonFor(zipOf(many), 'zip')).toBe('unsafe_archive');
    const zeros = Buffer.alloc(70 * 1024 * 1024);
    const bomb = zipOf({ 'a.txt': zeros, 'b.txt': zeros, 'c.txt': zeros });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect(await reasonFor(bomb, 'zip')).toBe('unsafe_archive');
  });
});

describe('[NFR-CMP-004] photos', () => {
  it.each(['field.jpg', 'field.heic'])('%s loses its hidden data', async (name) => {
    const original = await sample(name);
    expect(original.includes('TestCam')).toBe(true);
    const type = name.endsWith('heic') ? 'heic' : 'jpg';

    const checked = await check(original, type);
    expect(checked).toMatchObject({ type: 'jpg', contentType: 'image/jpeg', geo: null });
    expect((await sharp(checked.bytes).metadata()).exif).toBeUndefined();
    expect(checked.bytes.includes('TestCam')).toBe(false);
    expect((await sharp(checked.small ?? undefined).metadata()).format).toBe('webp');

    const kept = await check(original, type, true);
    expect(kept.geo?.latitude).toBeCloseTo(-1.95);
    expect((await sharp(kept.bytes).metadata()).exif).toBeUndefined();
  });

  it('are turned the right way up', async () => {
    const { preview } = await check(await sample('field.jpg'), 'jpg');
    expect(preview).toEqual({ kind: 'picture', width: 48, height: 64 });
  });
});
