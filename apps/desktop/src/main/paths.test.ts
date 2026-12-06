import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { applyUserDataOverride, USER_DATA_ENV } from './paths';

describe('applyUserDataOverride', () => {
  it('AC7: sets userData from ALICE_USER_DATA', () => {
    const app = { setPath: vi.fn() };
    const dir = resolve('/tmp/alice-test-profile');
    expect(applyUserDataOverride(app, { [USER_DATA_ENV]: dir })).toBe(dir);
    expect(app.setPath).toHaveBeenCalledWith('userData', dir);
  });

  it('AC7: leaves userData alone when unset or empty', () => {
    const app = { setPath: vi.fn() };
    expect(applyUserDataOverride(app, {})).toBeNull();
    expect(applyUserDataOverride(app, { [USER_DATA_ENV]: '' })).toBeNull();
    expect(app.setPath).not.toHaveBeenCalled();
  });

  it('rejects a relative path', () => {
    const app = { setPath: vi.fn() };
    expect(() => applyUserDataOverride(app, { [USER_DATA_ENV]: 'relative/dir' })).toThrow(/absolute path/);
    expect(app.setPath).not.toHaveBeenCalled();
  });
});
