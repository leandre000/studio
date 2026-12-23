import { notFound } from 'next/navigation';
import { cache } from 'react';

/** Asks the API from the server, so that a page for everybody has its words from the start. */
export const getPublic = cache(async (path: string): Promise<unknown> => {
  const origin = process.env['API_ORIGIN'] ?? 'http://localhost:4000';
  // Never kept: a paper that was taken back is gone at once (FR-PUB-005).
  const response = await fetch(`${origin}/api/v1/public${path}`, { cache: 'no-store' });
  if (response.status === 404 || response.status === 400) notFound();
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
  return response.json();
});

/** A part of an address, which may hold anything. */
export const part = (text: string): string => encodeURIComponent(decodeURIComponent(text));
