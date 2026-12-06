import { originOf } from './ipc/sender';

/** True only for URLs on one of the app's own origins. */
export function isAllowedNavigation(url: string, allowedOrigins: readonly string[]): boolean {
  const origin = originOf(url);
  return origin !== null && allowedOrigins.includes(origin);
}

interface PreventableEvent {
  preventDefault(): void;
}

/** The subset of WebContents that hardenWebContents uses (kept small so it can be faked in tests). */
export interface HardenableContents {
  on(event: 'will-navigate' | 'will-redirect', listener: (event: PreventableEvent, url: string) => void): unknown;
  on(event: 'will-attach-webview', listener: (event: PreventableEvent) => void): unknown;
  setWindowOpenHandler(handler: (details: { url: string }) => { action: 'deny' }): void;
}

/**
 * Applies navigation rules to a webContents (electron-security §3): navigation and
 * redirects only within the app, no new windows, no <webview>.
 */
export function hardenWebContents(contents: HardenableContents, allowedOrigins: readonly string[]): void {
  const blockExternal = (event: PreventableEvent, url: string) => {
    if (!isAllowedNavigation(url, allowedOrigins)) event.preventDefault();
  };
  contents.on('will-navigate', blockExternal);
  contents.on('will-redirect', blockExternal);
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}
