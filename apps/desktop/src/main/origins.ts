import { APP_ORIGIN } from '@shared/channels';
import { originOf } from './ipc/sender';

/**
 * Origins the app trusts: the packaged UI, plus the electron-vite dev server
 * only when running unpackaged in development.
 */
export function trustedOrigins(isPackaged: boolean, devServerUrl: string | undefined): string[] {
  const origins = [APP_ORIGIN];
  if (!isPackaged && devServerUrl) {
    const dev = originOf(devServerUrl);
    if (dev) origins.push(dev);
  }
  return origins;
}
