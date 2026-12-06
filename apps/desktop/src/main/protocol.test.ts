import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CONTENT_SECURITY_POLICY } from './csp';
import { contentTypeFor, createAppProtocolHandler, resolveAppPath } from './protocol';

const ROOT = resolve('/srv/app/renderer');

describe('resolveAppPath', () => {
  it.each([
    ['app://alice/', 'index.html'],
    ['app://alice', 'index.html'],
    ['app://alice/index.html', 'index.html'],
    ['app://alice/assets/index-abc.js', join('assets', 'index-abc.js')],
    ['app://alice/assets/a%20b.css', join('assets', 'a b.css')],
    ['app://alice/index.html?x=1#y', 'index.html'],
    ['app://alice/assets/file..name.js', join('assets', 'file..name.js')],
  ])('maps %s inside the root', (url, rel) => {
    expect(resolveAppPath(ROOT, url)).toBe(join(ROOT, rel));
  });

  it.each([
    ['AC4: dot-dot traversal', 'app://alice/../secret.txt'],
    ['AC4: encoded traversal', 'app://alice/%2e%2e/secret.txt'],
    ['AC4: encoded slash traversal', 'app://alice/assets%2f..%2f..%2fsecret.txt'],
    ['AC4: deep encoded traversal', 'app://alice/assets/%2e%2e/%2e%2e/%2e%2e/etc/passwd'],
    ['AC4: backslash traversal', 'app://alice/..%5c..%5csecret.txt'],
    ['AC4: null byte', 'app://alice/index.html%00.js'],
    ['malformed escape', 'app://alice/%E0%A4%A'],
    ['wrong host', 'app://evil/index.html'],
    ['wrong scheme', 'https://alice/index.html'],
    ['file scheme', 'file:///etc/passwd'],
    ['not a URL', 'nonsense'],
  ])('rejects %s', (_label, url) => {
    expect(resolveAppPath(ROOT, url)).toBeNull();
  });
});

describe('contentTypeFor', () => {
  it.each([
    ['index.html', 'text/html; charset=utf-8'],
    ['a.JS', 'text/javascript; charset=utf-8'],
    ['s.css', 'text/css; charset=utf-8'],
    ['f.woff2', 'font/woff2'],
    ['blob.bin', 'application/octet-stream'],
  ])('%s → %s', (file, type) => {
    expect(contentTypeFor(file)).toBe(type);
  });
});

describe('createAppProtocolHandler', () => {
  it('AC4: serves files with the strict CSP and content type', async () => {
    const read = vi.fn(async () => new TextEncoder().encode('<html></html>'));
    const res = await createAppProtocolHandler(ROOT, read)({ url: 'app://alice/' });
    expect(read).toHaveBeenCalledWith(join(ROOT, 'index.html'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await res.text()).toBe('<html></html>');
  });

  it('AC4: returns 403 for traversal without touching the filesystem', async () => {
    const read = vi.fn();
    const res = await createAppProtocolHandler(ROOT, read)({ url: 'app://alice/%2e%2e/secret' });
    expect(res.status).toBe(403);
    expect(read).not.toHaveBeenCalled();
  });

  it('returns 404 when the file cannot be read', async () => {
    const read = vi.fn(async () => {
      throw new Error('ENOENT');
    });
    const res = await createAppProtocolHandler(ROOT, read)({ url: 'app://alice/missing.js' });
    expect(res.status).toBe(404);
  });
});
