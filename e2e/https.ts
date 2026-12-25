import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { constants, createSecureServer, type Http2SecureServer } from 'node:http2';
import { pipeline } from 'node:stream';

/** A key and certificate for this run only, in one text. The test browsers accept any. */
export const makeCertificate = (): Buffer =>
  // prettier-ignore
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
    '-keyout', '-',
  ], { stdio: ['ignore', 'pipe', 'ignore'] });

/** HTTP/2 names the method and address in headers of its own, and drops these. */
const isPlainHeader = ([name]: [string, unknown]) =>
  !name.startsWith(':') && !['connection', 'keep-alive', 'transfer-encoding'].includes(name);

/**
 * A browser with this cookie gets no answer, as without a connection. Firefox and Safari do
 * not take a service worker offline when Playwright is asked to.
 */
export const NO_CONNECTION = 'no-connection';

/** Puts HTTPS and HTTP/2 in front of a server, as the host does on the real site. */
export function serveHttps(certificate: Buffer, port: number, behind: number): Http2SecureServer {
  const options = { key: certificate, cert: certificate, allowHTTP1: true };
  const server = createSecureServer(options, (incoming, outgoing) => {
    const { method, url, headers, authority } = incoming;
    if (headers.cookie?.includes(`${NO_CONNECTION}=`)) {
      if (incoming.httpVersionMajor === 2) outgoing.stream.close(constants.NGHTTP2_INTERNAL_ERROR);
      else incoming.socket.destroy();
      return;
    }
    const onward = request(
      {
        host: 'localhost',
        port: behind,
        method,
        path: url,
        headers: {
          ...Object.fromEntries(Object.entries(headers).filter(isPlainHeader)),
          host: headers.host ?? authority,
          'x-forwarded-proto': 'https',
        },
      },
      (answer) => {
        // Whoever asked has gone.
        const { destroyed } = incoming.httpVersionMajor === 2 ? outgoing.stream : outgoing;
        if (destroyed) {
          answer.destroy();
          return;
        }
        const answered = Object.entries(answer.headers).filter(isPlainHeader);
        outgoing.writeHead(answer.statusCode ?? 502, Object.fromEntries(answered));
        pipeline(answer, outgoing, () => undefined);
      },
    );
    onward.on('error', () => outgoing.destroy());
    pipeline(incoming, onward, () => undefined);
  });
  return server.listen(port);
}
