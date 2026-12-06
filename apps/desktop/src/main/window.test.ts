import { describe, expect, it, vi } from 'vitest';

const constructed: unknown[] = [];
vi.mock('electron', () => ({
  BrowserWindow: class {
    constructor(options: unknown) {
      constructed.push(options);
    }
  },
}));

const { SECURE_WEB_PREFERENCES, createSecureWindow, secureWindowOptions } = await import('./window');

describe('SECURE_WEB_PREFERENCES', () => {
  it('AC3: has the mandatory secure defaults', () => {
    expect(SECURE_WEB_PREFERENCES).toEqual({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      experimentalFeatures: false,
    });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(SECURE_WEB_PREFERENCES)).toBe(true);
  });
});

describe('secureWindowOptions', () => {
  it('AC3: applies the secure defaults and the preload', () => {
    const options = secureWindowOptions({ width: 800, preload: '/abs/preload.js' });
    expect(options.width).toBe(800);
    expect(options.webPreferences).toEqual({ ...SECURE_WEB_PREFERENCES, preload: '/abs/preload.js' });
  });

  it('omits preload when none is given', () => {
    expect(secureWindowOptions({}).webPreferences).not.toHaveProperty('preload');
  });

  it('AC3: ignores webPreferences smuggled in by a caller', () => {
    const sneaky = { webPreferences: { nodeIntegration: true, sandbox: false } } as unknown as Parameters<
      typeof secureWindowOptions
    >[0];
    expect(secureWindowOptions(sneaky).webPreferences).toEqual(SECURE_WEB_PREFERENCES);
  });
});

describe('createSecureWindow', () => {
  it('AC3: constructs a BrowserWindow with the secure options', () => {
    createSecureWindow({ title: 'T', preload: '/p.js' });
    expect(constructed.at(-1)).toEqual({ title: 'T', webPreferences: { ...SECURE_WEB_PREFERENCES, preload: '/p.js' } });
  });
});
