import { describe, expect, it } from 'vitest';
import { MalwareScanner } from '../src/evidence/scanner.ts';
import { EICAR } from './eicar.ts';

/** A real ClamAV. CI starts one for this file; elsewhere a stand-in is used (evidence.test.ts). */
const address = process.env['TEST_CLAMAV_HOST'];

describe.runIf(address)('[FR-EVD-005] a real malware scanner', () => {
  const scanner = new MalwareScanner(address ?? '');

  it('finds the test virus and lets an ordinary file through', async () => {
    expect(await scanner.answers()).toBe(true);
    expect(await scanner.isClean(Buffer.from(EICAR))).toBe(false);
    expect(await scanner.isClean(Buffer.from('plot,count\nB-01,14'))).toBe(true);
  });

  it('takes the largest file a student may add', async () => {
    expect(await scanner.isClean(Buffer.alloc(25 * 1024 * 1024, 'a'))).toBe(true);
  });
});
