import { NextResponse, type NextRequest } from 'next/server';

/** Where files are kept. The browser sends them there and shows pictures from there. */
const STORAGE = process.env['STORAGE_ORIGIN']?.trim() ?? '';
/**
 * The style that Radix adds to a list to choose from, exactly as it is, and an empty one. Safari
 * checks that style before it has its text or its nonce. If an update changes it, the browser
 * tests say so.
 */
const LIST_STYLE =
  "'sha256-441zG27rExd4/il+NvIqyL8zFx5XmyNQtE381kSkUJk=' 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='";
const IS_DEV = process.env.NODE_ENV === 'development';

/** Security headers for every page (TDB 5.4). The API sets its own. */
export function proxy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const policy = [
    "default-src 'self'",
    // React's development build needs eval.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${IS_DEV ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'report-sample' ${IS_DEV ? "'unsafe-inline'" : `'nonce-${nonce}' ${LIST_STYLE}`}`,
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
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return response;
}

// The PDF reader runs apart from the page, and may use WebAssembly there.
export const config = { matcher: '/((?!api/|pdf/|_next/static|_next/image).*)' };
