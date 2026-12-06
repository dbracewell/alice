import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { APP_HOST, APP_SCHEME } from '@shared/channels';
import { CONTENT_SECURITY_POLICY } from './csp';

/** Privileges for the app:// scheme. Must be registered before the app is ready. */
export const APP_SCHEME_PRIVILEGES = {
  scheme: APP_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
} as const;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

/** A `..` path segment, raw or percent-encoded, delimited by slashes/backslashes (raw or encoded) or the end. */
const DOT_SEGMENT = /(?:^|[/\\]|%2f|%5c)(?:\.|%2e){2}(?:$|[/\\?#]|%2f|%5c)/i;

export function contentTypeFor(path: string): string {
  return MIME_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Maps an app:// URL to a file inside `rootDir`, or returns null if the URL is
 * malformed, on another scheme or host, or escapes `rootDir` (path traversal).
 */
export function resolveAppPath(rootDir: string, requestUrl: string): string | null {
  // The URL parser silently resolves `..` / `%2e%2e` segments (clamping them to the root).
  // Reject them outright instead, so traversal attempts never resolve to any file.
  if (DOT_SEGMENT.test(requestUrl)) return null;

  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) return null;

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return null;
  if (pathname === '/' || pathname === '') pathname = '/index.html';

  const root = resolve(rootDir);
  const target = resolve(join(root, pathname));
  const rel = relative(root, target);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).includes('..')) return null;
  return target;
}

export type ReadFileFn = (path: string) => Promise<Uint8Array<ArrayBuffer>>;

/** Creates the app:// request handler: serves files from `rootDir` with the strict CSP. */
export function createAppProtocolHandler(rootDir: string, read: ReadFileFn = readFile) {
  return async (request: { url: string }): Promise<Response> => {
    const path = resolveAppPath(rootDir, request.url);
    if (!path) return new Response('Forbidden', { status: 403 });
    try {
      const body = await read(path);
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': contentTypeFor(path),
          'Content-Security-Policy': CONTENT_SECURITY_POLICY,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  };
}
