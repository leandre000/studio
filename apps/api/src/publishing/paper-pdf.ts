import type { Element, ElementContent } from 'hast';
import { fromHtml } from 'hast-util-from-html';
import type { PaperView, StampedEvidence } from './paper.ts';
import { PdfWriter, type Run } from './pdf-writer.ts';

const day = (at: string): string =>
  new Date(at).toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', dateStyle: 'long' });

/** "Verified by RCIL: Jean Habimana, 14 November 2026. 1.2 Random quadrats" (FR-PUB-006). */
const stampOf = ({ verifiedBy, verifiedAt, outcomes }: StampedEvidence): string => {
  const who = [verifiedBy, verifiedAt && day(verifiedAt)].filter(Boolean).join(', ');
  const what = outcomes.map(({ code, title }) => `${code} ${title}`).join('; ');
  return `Verified by RCIL${who && `: ${who}`}. ${what}`;
};

const isElement = (node: ElementContent): node is Element => node.type === 'element';
const BLOCKS = new Set(['p', 'ul', 'ol', 'blockquote', 'pre', 'table', 'h4', 'h5', 'h6', 'hr']);

/** Words with how they look. Blocks inside, such as a paragraph in a list, become one line. */
function runsOf(nodes: ElementContent[], style: Omit<Run, 'text'> = {}): Run[] {
  return nodes.flatMap((node): Run[] => {
    if (node.type === 'text') return [{ ...style, text: node.value }];
    if (!isElement(node)) return [];
    const { tagName, children, properties } = node;
    const inside: Omit<Run, 'text'> = { ...style };
    if (tagName === 'strong' || tagName === 'th') inside.bold = true;
    if (tagName === 'em') inside.italic = true;
    if (tagName === 'sup' || tagName === 'sub') inside.raised = tagName;
    const href = properties['href'];
    // Marks for sources and evidence lead to places on the web page.
    if (tagName === 'a' && typeof href === 'string' && !href.startsWith('#')) inside.link = href;
    if (tagName === 'br') return [{ ...style, text: ' ' }];
    return [...runsOf(children, inside), ...(BLOCKS.has(tagName) ? [{ text: ' ' }] : [])];
  });
}

function writeBlocks(pdf: PdfWriter, nodes: ElementContent[], indent = 0, tag = 'P'): void {
  // Evidence stands between the blocks, and so does text without one.
  let loose: ElementContent[] = [];
  const flush = () => {
    pdf.paragraph(runsOf(loose), { indent, tag });
    loose = [];
  };
  for (const node of nodes) {
    if (!isElement(node) || !BLOCKS.has(node.tagName)) {
      loose.push(node);
      continue;
    }
    flush();
    const { tagName, children } = node;
    if (tagName === 'ul' || tagName === 'ol') writeList(pdf, node, indent);
    else if (tagName === 'blockquote') writeBlocks(pdf, children, indent + 24, 'BlockQuote');
    else if (tagName === 'table') writeTable(pdf, node);
    else if (/^h[4-6]$/.test(tagName)) {
      pdf.heading(
        Number(tagName[1]) as 4 | 5 | 6,
        runsOf(children)
          .map(({ text }) => text)
          .join(''),
      );
    } else if (tagName !== 'hr') pdf.paragraph(runsOf(children), { indent, tag });
  }
  flush();
}

function writeList(pdf: PdfWriter, list: Element, indent: number): void {
  const isInner = (node: ElementContent) =>
    isElement(node) && (node.tagName === 'ul' || node.tagName === 'ol');
  const ordered = list.tagName === 'ol';
  let start = Number(list.properties['start'] ?? 1);
  let items: Run[][] = [];
  const flush = () => {
    if (items.length > 0) pdf.list(items, { ordered, start, indent });
    start += items.length;
    items = [];
  };
  for (const item of list.children.filter(isElement)) {
    items.push(runsOf(item.children.filter((child) => !isInner(child))));
    for (const inner of item.children.filter(isInner)) {
      flush();
      writeList(pdf, inner as Element, indent + 22);
    }
  }
  flush();
}

function writeTable(pdf: PdfWriter, table: Element): void {
  const rows: Element[] = [];
  const find = (node: Element) => {
    for (const child of node.children.filter(isElement)) {
      if (child.tagName === 'tr') rows.push(child);
      else find(child);
    }
  };
  find(table);
  pdf.table(rows.map((row) => row.children.filter(isElement).map((cell) => runsOf(cell.children))));
}

/** The whole paper as a PDF. `pictures` go with the evidence, in the same order. */
export async function paperPdf(
  paper: PaperView,
  pictures: (Buffer | undefined)[],
): Promise<Buffer> {
  const pdf = new PdfWriter(paper);
  pdf.logo();
  pdf.heading(1, paper.title);
  pdf.paragraph([{ text: `${paper.author}, RCIL research trainee` }]);
  pdf.paragraph([{ text: `${paper.course.code} ${paper.course.title}` }], { small: true });
  for (const part of paper.parts) {
    pdf.heading(2, part.title);
    for (const section of part.sections) {
      pdf.heading(3, section.title);
      writeBlocks(pdf, fromHtml(section.html, { fragment: true }).children as ElementContent[]);
    }
  }
  if (paper.references.length > 0) {
    pdf.heading(2, 'References');
    for (const { before, title, after, url } of paper.references) {
      pdf.paragraph([
        { text: before },
        { text: title, italic: true },
        { text: after },
        ...(url ? [{ text: ' ' }, { text: url, link: url }] : []),
      ]);
    }
  }
  if (paper.evidence.length > 0) {
    pdf.heading(2, 'Evidence behind it');
    for (const [at, one] of paper.evidence.entries()) {
      pdf.heading(3, `Evidence ${at + 1}: ${one.title}`);
      const picture = pictures[at];
      if (picture) pdf.picture(picture, one.title);
      pdf.paragraph([{ text: stampOf(one) }], { small: true });
    }
  }
  return pdf.end('RCIL Learning Studio');
}
