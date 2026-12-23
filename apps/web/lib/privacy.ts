import { callApi } from './api.ts';

interface PersonExport {
  data: Record<string, unknown>;
  files: { name: string; url: string }[];
}

/** Everything about one person as a ZIP file: their data as JSON, and the files they sent. */
export async function exportPerson(id: string): Promise<{ zip: Blob; missing: number }> {
  const [{ strToU8, Zip, ZipPassThrough }, { data, files }] = await Promise.all([
    import('fflate'),
    callApi<PersonExport>('POST', `/users/${id}/export`),
  ]);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const zip = new Zip((error, part) => {
    if (error) throw error;
    parts.push(part);
  });
  const add = (name: string, bytes: Uint8Array<ArrayBuffer>) => {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(bytes, true);
  };
  const missing: string[] = [];
  // One at a time, so that a slow connection finishes something.
  for (const { name, url } of files) {
    const answer = await fetch(url).catch(() => null);
    if (answer?.ok) add(name, new Uint8Array(await answer.arrayBuffer()));
    else missing.push(name);
  }
  add('data.json', strToU8(JSON.stringify({ ...data, missingFiles: missing }, null, 2)));
  zip.end();
  return { zip: new Blob(parts, { type: 'application/zip' }), missing: missing.length };
}

export const erasePerson = (id: string) => callApi('DELETE', `/users/${id}`);
