import { NextResponse, type NextRequest } from 'next/server';

/** Where files are kept. The browser sends them there and shows pictures from there. */
const STORAGE = process.env['STORAGE_ORIGIN']?.trim() ?? '';
const IS_DEV = process.env.NODE_ENV === 'development';

/** Security headers for every page (TDB 5.4). The API sets its own. */
export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  // This page is kept as a plain file, so its one script cannot carry the nonce.
  const isPlainFile = request.nextUrl.pathname === '/no-connection.html';
  const ownScripts = isPlainFile ? '' : ` 'nonce-${nonce}' 'strict-dynamic'`;
  const policy = [
    "default-src 'self'",
    // React's development build needs eval.
    `script-src 'self'${ownScripts}${IS_DEV ? " 'unsafe-eval'" : ''}`,
    // With a sample, the browser tests can say which style was refused.
    `style-src 'self' 'report-sample' ${IS_DEV ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    `img-src 'self' data: blob: ${STORAGE}`,
    `connect-src 'self' ${STORAGE}`,
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ]
    .map((rule) => rule.trim())
    .join('; ');

  // Next.js reads the nonce from the request and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // A page that opened ours, or that ours opened, cannot reach into it.
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return response;
}

// The PDF reader runs apart from the page, and may use WebAssembly there.
export const config = { matcher: '/((?!api/|pdf/|_next/static|_next/image).*)' };
