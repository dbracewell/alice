import { CONTENT_SECURITY_POLICY } from '../src/main/csp';
import { expect, test } from './fixtures';

/**
 * Bounded wait used only to prove something does NOT happen. The tripwire server is local
 * and answers instantly, so an unblocked navigation would show up well within this window.
 */
const NEGATIVE_WAIT_MS = 1500;

test.describe('app shell', () => {
  test('AC2: opens one window with the ALICE placeholder and the version from the main process', async ({
    electronApp,
    mainWindow,
  }) => {
    const version = await electronApp.evaluate(({ app }) => app.getVersion());
    expect(version).toMatch(/^\d+\.\d+\.\d+/);

    await expect(mainWindow.getByRole('heading', { name: 'ALICE' })).toBeVisible();
    await expect(mainWindow.getByTestId('app-version')).toHaveText(`Version ${version}`);
    expect(electronApp.windows()).toHaveLength(1);
  });

  test('AC7: uses ALICE_USER_DATA as the userData path', async ({ electronApp, userDataDir }) => {
    expect(await electronApp.evaluate(({ app }) => app.getPath('userData'))).toBe(userDataDir);
  });
});

test.describe('renderer isolation', () => {
  test('AC3: the renderer has no Node or Electron globals', async ({ mainWindow }) => {
    const globals = await mainWindow.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      return {
        require: typeof w['require'],
        process: typeof w['process'],
        module: typeof w['module'],
        Buffer: typeof w['Buffer'],
        ipcRenderer: typeof w['ipcRenderer'],
        electron: typeof w['electron'],
      };
    });
    expect(globals).toEqual({
      require: 'undefined',
      process: 'undefined',
      module: 'undefined',
      Buffer: 'undefined',
      ipcRenderer: 'undefined',
      electron: 'undefined',
    });
  });

  test('AC6: the preload exposes only window.alice.app.getVersion', async ({ mainWindow }) => {
    const shape = await mainWindow.evaluate(() => ({
      top: Object.keys(window.alice),
      app: Object.keys(window.alice.app),
    }));
    expect(shape).toEqual({ top: ['app'], app: ['getVersion'] });
  });
});

test.describe('content loading and CSP', () => {
  test('AC4: the UI is served from app://alice, not file://', async ({ mainWindow }) => {
    expect(mainWindow.url()).toBe('app://alice/index.html');
  });

  test('AC4: app:// responses carry the strict CSP', async ({ mainWindow }) => {
    const csp = await mainWindow.evaluate(async () => {
      const res = await fetch('app://alice/index.html');
      return res.headers.get('content-security-policy');
    });
    expect(csp).toBe(CONTENT_SECURITY_POLICY);
  });

  test('AC4: the CSP blocks string evaluation and inline scripts', async ({ mainWindow }) => {
    // Playwright's evaluate() itself is exempt from the CSP eval check, so trigger string
    // evaluation from a timer (runs as page code) and observe the CSP violation reports.
    await mainWindow.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      const violations: string[] = [];
      w['__cspViolations'] = violations;
      document.addEventListener('securitypolicyviolation', (e) => violations.push(e.effectiveDirective));
      (window.setTimeout as unknown as (code: string, ms: number) => number)('window.__evalRan = true', 0);
      const script = document.createElement('script');
      script.textContent = 'window.__inlineRan = true';
      document.body.append(script);
    });

    await expect
      .poll(() =>
        mainWindow.evaluate(() => [...(window as unknown as { __cspViolations: string[] }).__cspViolations].sort()),
      )
      .toEqual(['script-src', 'script-src-elem']);
    const ran = await mainWindow.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      return { evalRan: w['__evalRan'] === true, inlineRan: w['__inlineRan'] === true };
    });
    expect(ran).toEqual({ evalRan: false, inlineRan: false });
  });

  test('AC4: path traversal over app:// never serves files outside the renderer', async ({ mainWindow }) => {
    // Chromium normalizes dot segments before the handler sees the URL (clamping to the root);
    // the handler additionally rejects raw traversal (unit tested). Either way: no file from out/main.
    const results = await mainWindow.evaluate(async () => {
      const urls = [
        'app://alice/../main/index.js',
        'app://alice/%2e%2e/main/index.js',
        'app://alice/..%2fmain%2findex.js',
      ];
      return Promise.all(
        urls.map(async (url) => {
          const res = await fetch(url);
          return { url, status: res.status, leaked: (await res.text()).includes('registerSchemesAsPrivileged') };
        }),
      );
    });
    for (const { status, leaked } of results) {
      expect([403, 404]).toContain(status);
      expect(leaked).toBe(false);
    }
  });
});

test.describe('navigation and permissions', () => {
  test('AC5: navigating to an external URL is blocked', async ({ electronApp, mainWindow, tripwire }) => {
    await mainWindow.evaluate((url) => {
      window.location.href = url;
    }, tripwire.url);
    await expect(mainWindow.waitForURL(/127\.0\.0\.1/, { timeout: NEGATIVE_WAIT_MS })).rejects.toThrow();
    expect(tripwire.requests).toEqual([]);
    // Ask the main process (Playwright's page tracks the cancelled navigation as pending forever).
    const url = await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]?.webContents.getURL(),
    );
    expect(url).toBe('app://alice/index.html');
  });

  test('AC5: window.open is denied', async ({ electronApp, mainWindow, tripwire }) => {
    const opened = await mainWindow.evaluate((url) => window.open(url) !== null, tripwire.url);
    expect(opened).toBe(false);
    await expect(electronApp.waitForEvent('window', { timeout: NEGATIVE_WAIT_MS })).rejects.toThrow();
    expect(electronApp.windows()).toHaveLength(1);
    expect(tripwire.requests).toEqual([]);
  });

  test('AC5: permission requests are denied', async ({ mainWindow }) => {
    const result = await mainWindow.evaluate(async () => {
      const notification = await Notification.requestPermission();
      const geolocation = (await navigator.permissions.query({ name: 'geolocation' })).state;
      let camera = 'granted';
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch (error) {
        camera = (error as Error).name;
      }
      return { notification, geolocation, camera };
    });
    expect(result.notification).toBe('denied');
    expect(result.geolocation).toBe('denied');
    expect(result.camera).not.toBe('granted');
  });
});
