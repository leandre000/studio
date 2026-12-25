import { fromBufferPromise, type Entry, type ZipFile } from 'yauzl';
import { canPointOutside, checkOfficeName, checkOfficePart } from './active-content.ts';
import { Rejected } from './rejected.ts';

/** TDB 5.5. */
const MAX_ENTRIES = 200;
const MAX_EXPANDED_BYTES = 200 * 1024 * 1024;
/** Text parts of a document that are read whole. */
const MAX_PART_BYTES = 30 * 1024 * 1024;
/** Things a computer runs when opened. None of them is evidence. */
const RUNS =
  /\.(exe|dll|com|scr|msi|msix|bat|cmd|ps1|psm1|vbs|vbe|js|jse|mjs|wsf|wsh|hta|jar|apk|app|dmg|pkg|deb|rpm|sh|bash|lnk|reg|cpl|gadget|html?|xhtml|svg|docm|xlsm|pptm|dotm|xltm|potm|xlam|ppam)$/i;
const ARCHIVE = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|iso|cab)$/i;
const RUNNING_STARTS = ['MZ', '\u007fELF', '\u00cf\u00fa\u00ed\u00fe', '\u00ca\u00fe\u00ba\u00be'];

type Document = 'docx' | 'xlsx' | 'pptx';
const MAIN_PART: Record<Document, string> = {
  docx: 'word/document.xml',
  xlsx: 'xl/workbook.xml',
  pptx: 'ppt/presentation.xml',
};

/** Reads one entry to its end, so that a size that is not true cannot hide a bomb. */
async function expand(zip: ZipFile, entry: Entry, room: number, keep?: Buffer[]): Promise<number> {
  const stream = await zip.openReadStreamPromise(entry);
  let size = 0;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    if (size === 0) {
      const start = chunk.toString('latin1', 0, 4);
      if (RUNNING_STARTS.some((mark) => start.startsWith(mark))) {
        throw new Rejected('unsafe_archive');
      }
    }
    size += chunk.length;
    if (size > room) throw new Rejected('unsafe_archive');
    keep?.push(chunk);
  }
  return size;
}

/** Opens a ZIP file, or an Office document, which is one too, and looks at everything in it. */
export async function checkArchive(bytes: Buffer, type: 'zip' | Document): Promise<void> {
  const names = new Set<string>();
  try {
    // Names that lead out of the folder, and sizes that are not true, make this throw.
    const zip = await fromBufferPromise(bytes, { lazyEntries: true });
    if (zip.entryCount === 0 || zip.entryCount > MAX_ENTRIES) {
      // Documents with many pictures have more parts, and nobody unpacks those by hand.
      if (type === 'zip' || zip.entryCount > MAX_ENTRIES * 10) throw new Rejected('unsafe_archive');
    }
    let expanded = 0;
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      names.add(name);
      if (type === 'zip' && (RUNS.test(name) || ARCHIVE.test(name))) {
        throw new Rejected('unsafe_archive');
      }
      if (/vbaProject\.bin$/i.test(name)) throw new Rejected('macros');
      if (name.endsWith('/')) continue;
      const room = MAX_EXPANDED_BYTES - expanded;
      if (type === 'zip') {
        expanded += await expand(zip, entry, room);
        continue;
      }
      checkOfficeName(name);
      if (canPointOutside(name)) {
        const part: Buffer[] = [];
        expanded += await expand(zip, entry, Math.min(room, MAX_PART_BYTES), part);
        checkOfficePart(name, Buffer.concat(part));
      } else {
        expanded += await expand(zip, entry, room);
      }
    }
  } catch (error) {
    throw error instanceof Rejected ? error : new Rejected('unreadable');
  }
  if (type !== 'zip' && !(names.has('[Content_Types].xml') && names.has(MAIN_PART[type]))) {
    throw new Rejected('wrong_content');
  }
}
