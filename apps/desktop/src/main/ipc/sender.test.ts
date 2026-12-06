import { describe, expect, it } from 'vitest';
import { assertTrustedSender, originOf } from './sender';

const ALLOWED = ['app://alice', 'http://localhost:5173'];

describe('originOf', () => {
  it.each([
    ['app://alice/index.html', 'app://alice'],
    ['app://alice', 'app://alice'],
    ['http://localhost:5173/src/main.tsx', 'http://localhost:5173'],
    ['https://example.com/a?b#c', 'https://example.com'],
  ])('%s → %s', (url, origin) => {
    expect(originOf(url)).toBe(origin);
  });

  it.each(['not a url', '', 'file:///etc/passwd', 'about:blank'])('returns null for %j', (url) => {
    expect(originOf(url)).toBeNull();
  });
});

describe('assertTrustedSender', () => {
  it('AC6: accepts a frame on an allowed origin', () => {
    expect(() => assertTrustedSender({ senderFrame: { url: 'app://alice/index.html' } }, ALLOWED)).not.toThrow();
  });

  it('AC6: rejects an untrusted origin', () => {
    expect(() => assertTrustedSender({ senderFrame: { url: 'https://evil.example/' } }, ALLOWED)).toThrow(
      /untrusted origin https:\/\/evil\.example/,
    );
  });

  it('AC6: rejects a look-alike host', () => {
    expect(() => assertTrustedSender({ senderFrame: { url: 'app://alice.evil/' } }, ALLOWED)).toThrow(/untrusted/);
  });

  it('AC6: rejects a missing sender frame', () => {
    expect(() => assertTrustedSender({ senderFrame: null }, ALLOWED)).toThrow(/no sender frame/);
    expect(() => assertTrustedSender({}, ALLOWED)).toThrow(/no sender frame/);
  });

  it('rejects an unparseable frame URL', () => {
    expect(() => assertTrustedSender({ senderFrame: { url: 'about:blank' } }, ALLOWED)).toThrow(
      /untrusted origin about:blank/,
    );
  });
});
