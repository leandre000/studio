import { AwsV4Signer } from 'aws4fetch';
import { once } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buffer } from 'node:stream/consumers';

const keys = { accessKeyId: 'local-key', secretAccessKey: 'local-secret' };
const REGION = 'local';

interface Stored {
  bytes: Buffer;
  type: string;
}

export interface LocalStorage {
  port: number;
  files: Map<string, Stored>;
  env: Record<string, string>;
  close: () => Promise<void>;
}

/** Signs the same request again, as the real storage does, to see if the link was changed. */
async function isSigned(request: IncomingMessage, url: URL): Promise<boolean> {
  const query = new URLSearchParams(url.search);
  const signature = query.get('X-Amz-Signature');
  const datetime = query.get('X-Amz-Date') ?? '';
  const names = query.get('X-Amz-SignedHeaders')?.split(';') ?? [];
  const made = Date.parse(
    datetime.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'),
  );
  if (!(Date.now() < made + Number(query.get('X-Amz-Expires')) * 1000)) return false;
  for (const name of [...query.keys()]) {
    if (/^X-Amz-(Signature|Date|Algorithm|Credential|SignedHeaders)$/.test(name))
      query.delete(name);
  }
  const headers = names
    .filter((name) => name !== 'host')
    .map((name): [string, string] => [name, String(request.headers[name] ?? '')]);
  const again = await new AwsV4Signer({
    ...keys,
    method: request.method ?? 'GET',
    url: `${url.origin}${url.pathname}?${query.toString()}`,
    headers,
    region: REGION,
    service: 's3',
    signQuery: true,
    allHeaders: true,
    datetime,
  }).sign();
  return again.url.searchParams.get('X-Amz-Signature') === signature;
}

/** Keeps files in memory and speaks as much of the S3 protocol as the API uses. For tests. */
export async function startLocalStorage(origin: string): Promise<LocalStorage> {
  const files = new Map<string, Stored>();
  const server = createServer((request, response) => {
    const answer = async () => {
      const url = new URL(request.url ?? '/', `http://${request.headers.host ?? ''}`);
      response.setHeader('Access-Control-Allow-Origin', origin);
      if (request.method === 'OPTIONS') {
        response.setHeader('Access-Control-Allow-Methods', 'PUT, GET');
        response.setHeader('Access-Control-Allow-Headers', 'content-type');
        return response.writeHead(204).end();
      }
      const body = await buffer(request);
      if (!(await isSigned(request, url))) return response.writeHead(403).end();
      if (request.method === 'PUT') {
        files.set(url.pathname, { bytes: body, type: request.headers['content-type'] ?? '' });
        return response.writeHead(200).end();
      }
      const file = files.get(url.pathname);
      if (!file) return response.writeHead(404).end();
      if (request.method === 'DELETE') {
        files.delete(url.pathname);
        return response.writeHead(204).end();
      }
      response.writeHead(200, {
        'content-type': url.searchParams.get('response-content-type') ?? file.type,
        'content-length': file.bytes.length,
        'content-disposition': url.searchParams.get('response-content-disposition') ?? '',
      });
      return response.end(request.method === 'HEAD' ? undefined : file.bytes);
    };
    answer().catch(() => response.destroy());
  });
  server.listen(0);
  await once(server, 'listening');
  const { port: listening } = server.address() as AddressInfo;
  return {
    port: listening,
    files,
    env: {
      STORAGE_ENDPOINT: `http://localhost:${listening}`,
      STORAGE_REGION: REGION,
      STORAGE_ACCESS_KEY_ID: keys.accessKeyId,
      STORAGE_SECRET_ACCESS_KEY: keys.secretAccessKey,
    },
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}
