import { BrowserWindow, type BrowserWindowConstructorOptions, type WebPreferences } from 'electron';

/** Mandatory renderer settings (electron-security §1). Never weaken these. */
export const SECURE_WEB_PREFERENCES = Object.freeze({
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
  experimentalFeatures: false,
} satisfies WebPreferences);

export interface SecureWindowOptions extends Omit<BrowserWindowConstructorOptions, 'webPreferences'> {
  /** Absolute path to a trusted, local preload script. Omit for windows that show untrusted content. */
  preload?: string;
}

/** Builds BrowserWindow options. Callers cannot pass webPreferences, so the secure defaults can't be overridden. */
export function secureWindowOptions({ preload, ...options }: SecureWindowOptions): BrowserWindowConstructorOptions {
  return {
    ...options,
    webPreferences: { ...SECURE_WEB_PREFERENCES, ...(preload ? { preload } : {}) },
  };
}

/** The only way the app creates windows. */
export function createSecureWindow(options: SecureWindowOptions): BrowserWindow {
  return new BrowserWindow(secureWindowOptions(options));
}
