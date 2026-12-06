import { describe, expect, it, vi } from 'vitest';
import {
  GRANTED_PERMISSIONS,
  installPermissionHandlers,
  isPermissionGranted,
  type PermissionSession,
} from './permissions';

describe('permissions', () => {
  it('grants nothing by default', () => {
    expect(GRANTED_PERMISSIONS.size).toBe(0);
  });

  it.each(['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal', 'unknown'])(
    'AC5: denies %s',
    (permission) => {
      expect(isPermissionGranted(permission)).toBe(false);
    },
  );

  it('AC5: installs request and check handlers that deny', () => {
    let request: Parameters<PermissionSession['setPermissionRequestHandler']>[0] | undefined;
    let check: Parameters<PermissionSession['setPermissionCheckHandler']>[0] | undefined;
    installPermissionHandlers({
      setPermissionRequestHandler: (h) => (request = h),
      setPermissionCheckHandler: (h) => (check = h),
    });
    const callback = vi.fn();
    request!({}, 'media', callback);
    expect(callback).toHaveBeenCalledWith(false);
    expect(check!({}, 'geolocation')).toBe(false);
  });
});
