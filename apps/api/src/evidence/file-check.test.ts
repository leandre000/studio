import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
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

describe('[FR-EVD-011] documents that can run something', () => {
  const pdf = (objects: string) => `%PDF-1.7\n${objects}\ntrailer << /Root 1 0 R >>\n%%EOF`;
  const packed = (objects: string, filter = '/FlateDecode') =>
    Buffer.concat([
      Buffer.from(`%PDF-1.7\n5 0 obj\n<< /Type /ObjStm /N 1 /Filter ${filter} >>\nstream\n`),
      deflateSync(objects),
      Buffer.from('\nendstream\nendobj\n%%EOF'),
    ]);

  it('accepts an ordinary PDF with links', async () => {
    const link = '1 0 obj << /A << /S /URI /URI (https://example.org/JSON) >> >> endobj';
    expect(await reasonFor(pdf(link), 'pdf')).toBe('accepted');
    expect(await reasonFor(packed('1 0 << /Type /Catalog >>'), 'pdf')).toBe('accepted');
    // What only looks like it, in the middle of a picture.
    const picture = '2 0 obj << /Length 4 >>\nstream\n/JS \nendstream endobj';
    expect(await reasonFor(pdf(picture), 'pdf')).toBe('accepted');
  });

  it('refuses scripts, programs and other files in a PDF, also hidden ones', async () => {
    for (const objects of [
      '1 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj',
      '1 0 obj << /S /J#61vaScript >> endobj',
      '1 0 obj << /S /Launch /F (cmd.exe) >> endobj',
      '1 0 obj << /Names << /EmbeddedFiles 2 0 R >> >> endobj',
      '1 0 obj << /Encrypt 3 0 R >> endobj',
    ]) {
      expect(await reasonFor(pdf(objects), 'pdf'), objects).toBe('active_content');
    }
    expect(await reasonFor(packed('1 0 << /JS (x) >>'), 'pdf')).toBe('active_content');
    expect(await reasonFor(packed('1 0 << >>', '/LZWDecode'), 'pdf')).toBe('active_content');
  });

  it('refuses documents that hold programs or fetch something when they open', async () => {
    const relation = (kind: string) => ({
      'word/_rels/settings.xml.rels': `<Relationships><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="https://example.org/x" TargetMode="External"/></Relationships>`,
    });
    expect(await reasonFor(zipOf({ ...docx, ...relation('hyperlink') }), 'docx')).toBe('accepted');
    const chart = { 'word/embeddings/Microsoft_Excel_Sheet1.xlsx': 'PK' };
    expect(await reasonFor(zipOf({ ...docx, ...chart }), 'docx')).toBe('accepted');
    for (const part of [
      relation('attachedTemplate'),
      { 'word/embeddings/oleObject1.bin': 'x' },
      { 'word/activeX/activeX1.xml': 'x' },
      { 'word/header1.xml': '<w:instrText>DDE</w:instrText><w:instrText>AUTO c</w:instrText>' },
    ]) {
      expect(await reasonFor(zipOf({ ...docx, ...part }), 'docx')).toBe('active_content');
    }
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
