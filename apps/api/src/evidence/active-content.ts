import { inflateSync } from 'node:zlib';
import { Rejected } from './rejected.ts';

const MAX_OBJECTS_BYTES = 50 * 1024 * 1024;
/** What makes a PDF run something, open something, carry other files, or hide all of that. */
const PDF_ACTIVE =
  /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|Encrypt)(?![^\s\0()<>[\]{}/%])/;

/** A name may be written with codes, such as /J#53 for /JS. */
const plainNames = (text: string): string =>
  text.replaceAll(/#([0-9a-f]{2})/gi, (_, code: string) =>
    String.fromCharCode(Number.parseInt(code, 16)),
  );

const refuse = (): never => {
  throw new Rejected('active_content');
};

/**
 * The same inside of a stream, where a reader may still find an object by its place. Without the
 * short names, which turn up by chance in the bytes of a picture.
 */
const HIDDEN_ACTIVE =
  /\/(JavaScript|Launch|EmbeddedFiles?|RichMedia|XFA|Encrypt)(?![^\s\0()<>[\]{}/%])/;
/** Objects packed together. The second form is for readers that do not ask for the first. */
const PACKED = /\/ObjStm|\/First\s{1,20}\d{1,10}(?!\d|\s{1,20}\d{1,10}\s{1,20}R)/;

/** Objects can be packed together, and then their names cannot be seen from outside. */
function unpack(head: string, body: Buffer): string {
  if (!head.includes('/Filter')) return body.toString('latin1');
  // Every program packs with this one alone. Anything else could only be meant to hide it.
  if (!/\/Filter\[?\/FlateDecode([\]/>]|$)/.test(head.replaceAll(/\s/g, ''))) return refuse();
  try {
    return inflateSync(body, { maxOutputLength: MAX_OBJECTS_BYTES }).toString('latin1');
  } catch {
    throw new Rejected('unreadable');
  }
}

/** Reads the objects of a PDF, but not its pictures and page texts, which cannot run. */
export function checkPdf(bytes: Buffer): void {
  const text = bytes.toString('latin1');
  /** Where what is not a stream begins, and where to look for the next stream. */
  let from = 0;
  let searchFrom = 0;
  let packedBytes = 0;
  /** So that a file full of beginnings is not read to its end for each of them. */
  const lastEnd = text.lastIndexOf('endstream');
  for (;;) {
    const at = text.indexOf('stream', searchFrom);
    if (at < 0) {
      const outside = plainNames(text.slice(from));
      if (PDF_ACTIVE.test(outside)) refuse();
      // Packed objects that never end, which some readers would open all the same.
      if (PACKED.test(outside)) throw new Rejected('unreadable');
      return;
    }
    const start = at + 'stream'.length;
    const line = /^[ \t]*(?:\r?\n|\r)/.exec(text.slice(start, start + 20))?.[0];
    if (line === undefined || start > lastEnd) {
      // Only the word, for example in a comment. What stood before it still belongs to what follows.
      searchFrom = start;
      continue;
    }
    const end = text.indexOf('endstream', start);
    const outside = plainNames(text.slice(from, at));
    if (PDF_ACTIVE.test(outside)) refuse();
    const body = bytes.subarray(start + line.length, end);
    if (HIDDEN_ACTIVE.test(plainNames(body.toString('latin1')))) refuse();
    if (PACKED.test(outside)) {
      const objects = unpack(outside, body);
      packedBytes += objects.length;
      if (packedBytes > MAX_OBJECTS_BYTES) throw new Rejected('unreadable');
      if (PDF_ACTIVE.test(plainNames(objects))) refuse();
    }
    from = end + 'endstream'.length;
    searchFrom = from;
  }
}

/** Parts of an Office document that hold other files or programs. */
const OFFICE_ACTIVE = /(^|\/)activeX\/|(^|\/)embeddings\/.*\.(bin|exe|docm|xlsm|pptm|js|vbs)$/i;
/** The cells of a table. They cannot say "start that", and can be very long. */
const CELLS = /^xl\/(worksheets\/[^/]+|sharedStrings)\.xml$/i;
/** Parts that can say "fetch this" or "start that", whatever their name is. */
export function canPointOutside(name: string, start: Buffer): boolean {
  // XML, also in an alphabet that is refused below, or with an empty beginning.
  const isXml = /^(?:\u00ef\u00bb\u00bf)?\s*(?:<|$)|^\u00ff\u00fe|^\u00fe\u00ff|^\0</;
  return !CELLS.test(name) && isXml.test(start.toString('latin1'));
}

export function checkOfficeName(name: string): void {
  if (OFFICE_ACTIVE.test(name)) refuse();
}

/** A letter may be written with its number, such as &#68; for D. */
const plainLetters = (text: string): string =>
  text.replaceAll(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));/gi, (_, hex?: string, decimal?: string) => {
    const code = hex ? Number.parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

export function checkOfficePart(name: string, bytes: Buffer): void {
  // Office writes UTF-8. Another alphabet would only hide what is looked for here.
  if (/^(\u00ff\u00fe|\u00fe\u00ff|<\0|\0<)/.test(bytes.toString('latin1', 0, 2))) {
    throw new Rejected('unreadable');
  }
  const text = plainLetters(bytes.toString('utf8'));
  // No program writes these. They can give a word another name.
  if (/<!(DOCTYPE|ENTITY)/i.test(text)) refuse();
  const isRelations = /\.rels$/i.test(name);
  let commands = '';
  for (const element of elementsOf(text)) {
    if (isRelations) checkRelation(element);
    else commands += commandOf(element);
  }
  if (/\bDDE(AUTO)?\b/i.test(commands)) refuse();
}

/** One after the other, each with the text behind it. An expression over it all can take hours. */
function* elementsOf(text: string): Generator<string> {
  let at = text.indexOf('<');
  while (at >= 0) {
    const next = text.indexOf('<', at + 1);
    yield text.slice(at + 1, next < 0 ? undefined : next);
    at = next;
  }
}

/** What stands in a field, such as "PAGE" for the number of the page. */
function commandOf(element: string): string {
  const end = element.indexOf('>');
  const tag = end < 0 ? element : element.slice(0, end);
  const [name = ''] = tag.split(/[\s/]/, 1);
  const kind = name.slice(name.indexOf(':') + 1);
  if (kind === 'ddeLink') refuse();
  if (kind === 'instrText') return element.slice(tag.length + 1);
  return kind === 'fldSimple' ? tag.slice(name.length) : '';
}

function checkRelation(relation: string): void {
  if (/\/vbaProject["']/i.test(relation)) throw new Rejected('macros');
  if (/\/(oleObject|control|activeXControlBinary)["']/i.test(relation)) refuse();
  // Links that people click are fine. These are fetched as soon as the document opens.
  if (
    /TargetMode\s*=\s*["']External/i.test(relation) &&
    /\/(attachedTemplate|frame|subDocument)["']/i.test(relation)
  ) {
    refuse();
  }
  // Looked through when it is among its own kind, and not among the cells.
  if (/\/externalLink["']/i.test(relation) && !/externalLinks\//i.test(relation)) refuse();
}
