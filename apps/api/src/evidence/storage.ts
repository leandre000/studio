import { AwsV4Signer } from 'aws4fetch';
import type { Config } from '../config.ts';
import type { fetchAllowed } from '../egress.ts';

const LINK_SECONDS = 5 * 60;
const WAIT_MS = 60_000;

export interface StorageSettings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

interface Signed {
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  key: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  /** How long the link works. */
  seconds?: number;
}

/** Files, in any storage that speaks the S3 protocol. Nobody reaches it without a signed link. */
export class FileStorage {
  readonly #settings: StorageSettings;
  readonly #fetcher: typeof fetchAllowed;
  readonly #hosts: ReadonlySet<string>;

  constructor(settings: StorageSettings, fetcher: typeof fetchAllowed) {
    this.#settings = settings;
    this.#fetcher = fetcher;
    this.#hosts = new Set([new URL(settings.endpoint).hostname]);
  }

  /** For the browser to send one file of exactly this size, straight to storage. */
  async uploadLink(key: string, size: number): Promise<{ url: string; expiresAt: Date }> {
    const url = await this.#sign({
      method: 'PUT',
      key,
      headers: { 'content-length': String(size) },
    });
    return { url, expiresAt: new Date(Date.now() + LINK_SECONDS * 1000) };
  }

  /**
   * Saves as a file, unless it is to be shown on a page. A file goes out as plain bytes, because
   * some browsers would open a table or a text instead of saving it.
   */
  async downloadLink(
    key: string,
    fileName: string,
    show = false,
    seconds = LINK_SECONDS,
  ): Promise<string> {
    return this.#sign({
      seconds,
      method: 'GET',
      key,
      query: show
        ? { 'response-content-disposition': 'inline' }
        : {
            'response-content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName).replaceAll("'", '%27')}`,
            'response-content-type': 'application/octet-stream',
          },
    });
  }

  /** Null when there is no such file. */
  async size(key: string): Promise<number | null> {
    const response = await this.#call({ method: 'HEAD', key });
    if (response.status === 404) return null;
    this.#expectOk(response);
    return Number(response.headers.get('content-length'));
  }

  async read(key: string): Promise<Buffer> {
    const response = await this.#call({ method: 'GET', key });
    this.#expectOk(response);
    return Buffer.from(await response.arrayBuffer());
  }

  async write(key: string, bytes: Buffer, contentType: string): Promise<void> {
    const headers = { 'content-type': contentType };
    this.#expectOk(await this.#call({ method: 'PUT', key, headers }, bytes));
  }

  async remove(key: string): Promise<void> {
    const response = await this.#call({ method: 'DELETE', key });
    if (response.status !== 404) this.#expectOk(response);
  }

  async #call(request: Signed, body?: Buffer): Promise<Response> {
    return this.#fetcher(
      await this.#sign(request),
      {
        method: request.method,
        ...(request.headers && { headers: request.headers }),
        ...(body && { body: new Uint8Array(body) }),
        signal: AbortSignal.timeout(WAIT_MS),
      },
      this.#hosts,
    );
  }

  #expectOk({ ok, status }: Response): void {
    if (!ok) throw new Error(`Storage answered ${status}`);
  }

  async #sign({
    method,
    key,
    headers = {},
    query = {},
    seconds = LINK_SECONDS,
  }: Signed): Promise<string> {
    const { endpoint, region, bucket, accessKeyId, secretAccessKey } = this.#settings;
    const url = new URL(`${endpoint}/${bucket}/${key}`);
    url.searchParams.set('X-Amz-Expires', String(seconds));
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    const signed = await new AwsV4Signer({
      method,
      url: url.href,
      headers,
      accessKeyId,
      secretAccessKey,
      region,
      service: 's3',
      signQuery: true,
      // The size too, so that a link for a small file cannot be used for a large one.
      allHeaders: true,
    }).sign();
    return signed.url.href;
  }
}

/** Nothing when the storage is not set up, or only in part. */
export function storageFrom(config: Config, fetcher: typeof fetchAllowed): FileStorage | undefined {
  const {
    STORAGE_ENDPOINT: endpoint,
    STORAGE_REGION: region,
    STORAGE_BUCKET: bucket,
    STORAGE_ACCESS_KEY_ID: accessKeyId,
    STORAGE_SECRET_ACCESS_KEY: secretAccessKey,
  } = config;
  if (!endpoint || !accessKeyId || !secretAccessKey) return undefined;
  return new FileStorage({ endpoint, region, bucket, accessKeyId, secretAccessKey }, fetcher);
}
