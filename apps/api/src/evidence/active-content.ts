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
  let from = 0;
  let packedBytes = 0;
  for (;;) {
    const at = text.indexOf('stream', from);
    const outside = plainNames(text.slice(from, at < 0 ? undefined : at));
    if (PDF_ACTIVE.test(outside)) refuse();
    if (at < 0) return;
    const start = at + 'stream'.length;
    const line = /^\r?\n/.exec(text.slice(start, start + 2))?.[0];
    const end = line === undefined ? -1 : text.indexOf('endstream', start);
    if (line === undefined || end < 0) {
      from = start;
      continue;
    }
    const head = outside.slice(outside.lastIndexOf('obj') + 1);
    if (/\/ObjStm\b/.test(head)) {
      const objects = unpack(head, bytes.subarray(start + line.length, end));
      packedBytes += objects.length;
      if (packedBytes > MAX_OBJECTS_BYTES) throw new Rejected('unreadable');
      if (PDF_ACTIVE.test(plainNames(objects))) refuse();
    }
    from = end + 'endstream'.length;
  }
}

/** Parts of an Office document that hold other files or programs. */
const OFFICE_ACTIVE = /(^|\/)activeX\/|(^|\/)embeddings\/.*\.(bin|exe|docm|xlsm|pptm|js|vbs)$/i;
/** Parts that can say "fetch this" or "start that". */
export const canPointOutside = (name: string): boolean =>
  /\.rels$|^word\/[^/]+\.xml$|^xl\/externalLinks\/[^/]+\.xml$/i.test(name);

export function checkOfficeName(name: string): void {
  if (OFFICE_ACTIVE.test(name)) refuse();
}

export function checkOfficePart(name: string, bytes: Buffer): void {
  // Office writes UTF-8. Another alphabet would only hide what is looked for here.
  if (/^(\u00ff\u00fe|\u00fe\u00ff|<\0|\0<)/.test(bytes.toString('latin1', 0, 2))) {
    throw new Rejected('unreadable');
  }
  const text = bytes.toString('utf8');
  if (/\.rels$/i.test(name)) {
    // Links that people click are fine. These are fetched as soon as the document opens.
    for (const relation of text.split('<')) {
      if (
        /TargetMode\s*=\s*["']External/i.test(relation) &&
        /\/(attachedTemplate|oleObject|frame|subDocument)["']/i.test(relation)
      ) {
        refuse();
      }
    }
    return;
  }
  if (/[<:]ddeLink\b/.test(text)) refuse();
  const commands = [...text.matchAll(/<w:instrText[^>]*>([^<]*)</g)].map(([, part]) => part);
  if (/\bDDE(AUTO)?\b/i.test(commands.join(''))) refuse();
}
