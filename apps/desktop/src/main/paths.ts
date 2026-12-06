import { isAbsolute } from 'node:path';

export const USER_DATA_ENV = 'ALICE_USER_DATA';

/**
 * Uses $ALICE_USER_DATA as the userData directory when set, so tests run with a fresh
 * profile (electron-testing). Must run before the app is ready. Returns the path applied, if any.
 */
export function applyUserDataOverride(
  app: { setPath(name: 'userData', path: string): void },
  env: Record<string, string | undefined>,
): string | null {
  const dir = env[USER_DATA_ENV];
  if (!dir) return null;
  if (!isAbsolute(dir)) throw new Error(`${USER_DATA_ENV} must be an absolute path, got "${dir}"`);
  app.setPath('userData', dir);
  return dir;
}
