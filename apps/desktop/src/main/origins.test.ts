import { describe, expect, it } from 'vitest';
import { trustedOrigins } from './origins';

describe('trustedOrigins', () => {
  it('trusts only app://alice when packaged, even if a dev URL is set', () => {
    expect(trustedOrigins(true, 'http://localhost:5173')).toEqual(['app://alice']);
  });

  it('adds the dev server origin when unpackaged', () => {
    expect(trustedOrigins(false, 'http://localhost:5173/')).toEqual(['app://alice', 'http://localhost:5173']);
  });

  it('ignores a missing or invalid dev URL', () => {
    expect(trustedOrigins(false, undefined)).toEqual(['app://alice']);
    expect(trustedOrigins(false, 'not a url')).toEqual(['app://alice']);
  });
});
