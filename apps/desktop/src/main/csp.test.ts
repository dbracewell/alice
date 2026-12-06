import { describe, expect, it, vi } from 'vitest';
import { CONTENT_SECURITY_POLICY, DEV_CONTENT_SECURITY_POLICY, installCspHeaders, withCsp } from './csp';

const directives = (policy: string) =>
  Object.fromEntries(
    policy
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .map(([k, ...v]) => [k, v]),
  );

describe('CONTENT_SECURITY_POLICY', () => {
  const csp = directives(CONTENT_SECURITY_POLICY);

  it('AC4: allows scripts only from self, with no unsafe-eval or unsafe-inline', () => {
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/unsafe-/);
  });

  it('AC4: blocks plugins, base-uri changes and framing', () => {
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
  });
});

describe('DEV_CONTENT_SECURITY_POLICY', () => {
  it('never allows unsafe-eval', () => {
    expect(DEV_CONTENT_SECURITY_POLICY).not.toMatch(/unsafe-eval/);
  });
});

describe('withCsp', () => {
  it('replaces any existing CSP header (any case) and keeps other headers', () => {
    const out = withCsp({ 'content-security-policy': ['x'], 'X-Other': 'y' }, 'P');
    expect(out).toEqual({ 'X-Other': ['y'], 'Content-Security-Policy': ['P'] });
  });

  it('handles missing headers', () => {
    expect(withCsp(undefined, 'P')).toEqual({ 'Content-Security-Policy': ['P'] });
  });
});

describe('installCspHeaders', () => {
  it('sets the CSP on every response', () => {
    let listener: Parameters<Parameters<typeof installCspHeaders>[0]['webRequest']['onHeadersReceived']>[0] | undefined;
    installCspHeaders({ webRequest: { onHeadersReceived: (l) => (listener = l) } }, 'P');
    const callback = vi.fn();
    listener!({ responseHeaders: { a: 'b' } }, callback);
    expect(callback).toHaveBeenCalledWith({ responseHeaders: { a: ['b'], 'Content-Security-Policy': ['P'] } });
  });
});
