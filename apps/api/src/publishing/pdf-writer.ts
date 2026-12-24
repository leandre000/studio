import { fileURLToPath } from 'node:url';
import { LOGO } from '@studio/shared';
import PDFDocument from 'pdfkit';

const INK = '#0f172a';
const SOFT = '#475569';
const LINE = '#cbd5e1';
const LINK = '#0b5a8a';
const MARGIN = 64;

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  raised?: 'sup' | 'sub';
  link?: string;
}
type Level = 1 | 2 | 3 | 4 | 5 | 6;
const SIZES: Record<Level, number> = { 1: 26, 2: 18, 3: 14, 4: 12.5, 5: 11.5, 6: 11 };
const BODY = 11;

/**
 * Each face has two files: one for most letters, and one for rarer ones, such as "ń" or "ŋ".
 * Every path is written out, because the host only brings along the files that it can see named.
 */
const FACES = [
  {
    name: 'plain',
    latin: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff',
      import.meta.url,
    ),
    more: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-ext-400-normal.woff',
      import.meta.url,
    ),
  },
  {
    name: 'italic',
    latin: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-400-italic.woff',
      import.meta.url,
    ),
    more: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-ext-400-italic.woff',
      import.meta.url,
    ),
  },
  {
    name: 'bold',
    latin: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff',
      import.meta.url,
    ),
    more: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-ext-600-normal.woff',
      import.meta.url,
    ),
  },
  {
    name: 'boldItalic',
    latin: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-600-italic.woff',
      import.meta.url,
    ),
    more: new URL(
      '../../node_modules/@fontsource/source-serif-4/files/source-serif-4-latin-ext-600-italic.woff',
      import.meta.url,
    ),
  },
] as const;
/** The letters that only the second file has. */
const RARE = /[\u0100-\u0130\u0132-\u0151\u0154-\u024f\u1e00-\u1eff]/;

/** Writes one A4 document that screen readers can follow: tagged, in order, with a language. */
export class PdfWriter {
  readonly #doc: PDFKit.PDFDocument;
  readonly #done: Promise<Buffer>;
  /** Everything readers can follow is in here, in order. */
  readonly #content: PDFKit.PDFStructureElement;

  constructor({ title, author }: { title: string; author: string }) {
    this.#doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      pdfVersion: '1.7',
      tagged: true,
      lang: 'en-GB',
      displayTitle: true,
      bufferPages: true,
      info: { Title: title, Author: author, Creator: 'RCIL Learning Studio' },
    });
    this.#content = this.#doc.struct('Document');
    this.#doc.addStructure(this.#content);
    for (const { name, latin, more } of FACES) {
      this.#doc
        .registerFont(name, fileURLToPath(latin))
        .registerFont(`${name}+`, fileURLToPath(more));
    }
    const chunks: Buffer[] = [];
    this.#done = new Promise((resolve, reject) => {
      this.#doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      this.#doc.on('end', () => {
        resolve(Buffer.concat(chunks));
      });
      this.#doc.on('error', reject);
    });
  }

  /** RCIL's letters at the top of the first page. */
  logo(): void {
    const doc = this.#doc;
    const height = 26;
    const top = doc.y;
    this.#tag(
      'Figure',
      () => {
        doc
          .save()
          .translate(MARGIN, top)
          .scale(height / LOGO.height);
        doc.path(LOGO.letters).fill(LOGO.navy, 'even-odd');
        doc.path(LOGO.c).fill(LOGO.green);
        doc.restore();
      },
      { alt: 'RCIL' },
    );
    doc.y = top + height + 24;
  }

  heading(level: Level, text: string): void {
    const size = SIZES[level];
    this.#room(size * 4);
    if (this.#doc.y > MARGIN) this.#doc.y += size * 0.7;
    this.#tag(`H${level}`, () => {
      this.#write([{ text, bold: true }], size);
    });
    this.#doc.y += size * 0.3;
  }

  paragraph(runs: Run[], { indent = 0, small = false, tag = 'P' } = {}): void {
    if (runs.every(({ text }) => text.trim() === '')) return;
    this.#tag(tag, () => {
      this.#write(runs, small ? 9.5 : BODY, indent, small ? SOFT : INK);
    });
    this.#doc.y += small ? 4 : 8;
  }

  list(items: Run[][], { ordered = false, start = 1, indent = 0 } = {}): void {
    const doc = this.#doc;
    const list = doc.struct('L');
    this.#content.add(list);
    for (const [at, runs] of items.entries()) {
      this.#room(BODY * 2);
      const top = doc.y;
      const item = doc.struct('LI');
      list.add(item);
      item.add(
        doc.struct('Lbl', {}, () => {
          doc.font('plain').fontSize(BODY).fillColor(INK);
          doc.text(ordered ? `${start + at}.` : '•', MARGIN + indent, top, { lineBreak: false });
        }),
      );
      item.add(
        doc.struct('LBody', {}, () => {
          doc.y = top;
          this.#write(runs, BODY, indent + 22);
        }),
      );
      item.end();
      doc.y += 3;
    }
    list.end();
    doc.y += 6;
  }

  table(rows: Run[][][], { hasHead = true } = {}): void {
    const [first] = rows;
    if (!first) return;
    const doc = this.#doc;
    const width = doc.page.width - 2 * MARGIN;
    const cell = width / Math.max(...rows.map((row) => row.length));
    const inner = cell - 12;
    const table = doc.struct('Table');
    this.#content.add(table);
    for (const [at, row] of rows.entries()) {
      const isHead = hasHead && at === 0;
      const heights = row.map((runs) => this.#height(runs, 9.5, inner));
      const height = Math.max(...heights, 12) + 10;
      this.#room(height);
      const top = doc.y;
      const line = doc.struct('TR');
      table.add(line);
      for (const [column, runs] of row.entries()) {
        line.add(
          doc.struct(isHead ? 'TH' : 'TD', {}, () => {
            doc.y = top + 5;
            this.#write(
              isHead ? runs.map((run) => ({ ...run, bold: true })) : runs,
              9.5,
              column * cell + 6,
              INK,
              inner,
            );
          }),
        );
      }
      line.end();
      doc.markContent('Artifact', { type: 'Layout' });
      doc
        .moveTo(MARGIN, top + height)
        .lineTo(MARGIN + width, top + height)
        .lineWidth(isHead ? 1 : 0.5)
        .strokeColor(LINE)
        .stroke();
      doc.endMarkedContent();
      doc.y = top + height;
    }
    table.end();
    doc.y += 12;
  }

  picture(image: Buffer, alt: string): void {
    const doc = this.#doc;
    const size = 200;
    this.#room(size + 10);
    this.#tag(
      'Figure',
      () => {
        // Without a place of its own, so that what follows starts below it.
        doc.x = MARGIN;
        doc.image(image, { fit: [size * 1.4, size] });
      },
      { alt },
    );
    doc.y += 8;
  }

  /** Adds the page numbers, and gives the whole file. */
  async end(footer: string): Promise<Buffer> {
    const doc = this.#doc;
    this.#content.end();
    const { count } = doc.bufferedPageRange();
    for (let at = 0; at < count; at++) {
      doc.switchToPage(at);
      // Below the margin, where text would otherwise start a page of its own.
      doc.page.margins.bottom = 0;
      doc.markContent('Artifact', { type: 'Pagination' });
      doc.font('plain').fontSize(8.5).fillColor(SOFT);
      doc.text(`${footer}   ${at + 1} / ${count}`, MARGIN, doc.page.height - 40, {
        width: doc.page.width - 2 * MARGIN,
        align: 'center',
        lineBreak: false,
      });
      doc.endMarkedContent();
    }
    doc.end();
    return this.#done;
  }

  #room(height: number): void {
    if (this.#doc.y + height > this.#doc.page.height - MARGIN) this.#doc.addPage();
  }

  #tag(tag: string, write: () => void, options: { alt?: string } = {}): void {
    this.#content.add(this.#doc.struct(tag, options, write));
  }

  /** The words in pieces that one font file can write. */
  #pieces(runs: Run[]) {
    return runs.flatMap((run) => {
      const face = run.bold
        ? run.italic
          ? 'boldItalic'
          : 'bold'
        : run.italic
          ? 'italic'
          : 'plain';
      const pieces: { run: Run; font: string; text: string }[] = [];
      for (const letter of run.text.replaceAll(/\s+/g, ' ')) {
        const font = RARE.test(letter) ? `${face}+` : face;
        const last = pieces.at(-1);
        if (last?.font === font) last.text += letter;
        else pieces.push({ run, font, text: letter });
      }
      return pieces;
    });
  }

  #height(runs: Run[], size: number, width: number): number {
    const text = runs.map((run) => run.text).join('');
    return this.#doc.font('bold').fontSize(size).heightOfString(text, { width, lineGap: 3 });
  }

  #write(
    runs: Run[],
    size: number,
    indent = 0,
    color = INK,
    width = this.#doc.page.width - 2 * MARGIN - indent,
  ): void {
    const doc = this.#doc;
    const pieces = this.#pieces(runs);
    doc.x = MARGIN + indent;
    for (const [at, { run, font, text }] of pieces.entries()) {
      const { link, raised } = run;
      doc
        .font(font)
        .fontSize(raised ? size * 0.7 : size)
        .fillColor(link ? LINK : color);
      doc.text(text, {
        width,
        lineGap: 3,
        continued: at < pieces.length - 1,
        link: link ?? null,
        underline: link !== undefined,
        ...(raised && { rise: raised === 'sup' ? size * 0.35 : -size * 0.15 }),
      } as PDFKit.Mixins.TextOptions);
    }
    doc.x = MARGIN;
  }
}
