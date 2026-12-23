import type { Source } from '@studio/shared';
import { callApi } from './api.ts';
import { getOrKept, keepOnDevice } from './offline.ts';

export type SourceDetails = Omit<Source, 'id'>;

const PATH = '/sources';

/** The newest first. Without a connection, the copy on this device. */
export async function getSources(): Promise<Source[]> {
  const answer = await getOrKept<{ sources: Source[] }>(PATH);
  await keepOnDevice(PATH, answer);
  return answer.sources;
}

export const addSource = (details: SourceDetails) => callApi<{ id: string }>('POST', PATH, details);
export const changeSource = (id: string, details: SourceDetails) =>
  callApi('PUT', `${PATH}/${id}`, details);
export const removeSource = (id: string) => callApi('DELETE', `${PATH}/${id}`);
