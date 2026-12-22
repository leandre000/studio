import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { createSecureServer, type Http2SecureServer } from 'node:http2';
import { pipeline } from 'node:stream';
import { HTTPS_PORT, WEB_PORT } from './settings.ts';

/** A key and certificate for this run only, in one text. The test browsers accept any. */
const makeCertificate = () =>
  // prettier-ignore
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
    '-keyout', '-',
  ], { stdio: ['ignore', 'pipe', 'ignore'] });

/** HTTP/2 names the method and address in headers of its own, and drops these. */
const isPlainHeader = ([name]: [string, unknown]) =>
  !name.startsWith(':') && !['connection', 'keep-alive', 'transfer-encoding'].includes(name);

/** Puts HTTPS and HTTP/2 in front of the web app, as the host does on the real site. */
export function serveHttps(): Http2SecureServer {
  const certificate = makeCertificate();
  const options = { key: certificate, cert: certificate, allowHTTP1: true };
  const server = createSecureServer(options, (incoming, outgoing) => {
    const { method, url, headers, authority } = incoming;
    const onward = request(
      {
        host: 'localhost',
        port: WEB_PORT,
        method,
        path: url,
        headers: {
          ...Object.fromEntries(Object.entries(headers).filter(isPlainHeader)),
          host: headers.host ?? authority,
          'x-forwarded-proto': 'https',
        },
      },
      (answer) => {
        const answered = Object.entries(answer.headers).filter(isPlainHeader);
        outgoing.writeHead(answer.statusCode ?? 502, Object.fromEntries(answered));
        pipeline(answer, outgoing, () => undefined);
      },
    );
    onward.on('error', () => outgoing.destroy());
    pipeline(incoming, onward, () => undefined);
  });
  return server.listen(HTTPS_PORT);
}
