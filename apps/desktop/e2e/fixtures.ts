import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, test as base, type ElectronApplication, type Page } from '@playwright/test';

/** The app directory: Electron reads package.json "main" (out/main/index.js) and its version from here. */
export const APP_DIR = resolve(__dirname, '..');

/** A local server that records every request, used to prove navigation and window.open are blocked. */
export interface Tripwire {
  url: string;
  requests: string[];
}

interface Fixtures {
  userDataDir: string;
  electronApp: ElectronApplication;
  mainWindow: Page;
  tripwire: Tripwire;
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  userDataDir: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'alice-e2e-'));
    await use(dir);
    rmSync(dir, { recursive: true, force: true });
  },

  electronApp: async ({ userDataDir }, use, testInfo) => {
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
    // Never let the app pick up a dev server or run as plain Node from the parent environment.
    delete env['ELECTRON_RENDERER_URL'];
    delete env['ELECTRON_RUN_AS_NODE'];

    const app = await electron.launch({
      args: [APP_DIR],
      env: { ...env, NODE_ENV: 'test', ALICE_USER_DATA: userDataDir },
    });
    await app.context().tracing.start({ screenshots: true, snapshots: true });

    await use(app);

    const failed = testInfo.status !== testInfo.expectedStatus;
    await app.context().tracing.stop(failed ? { path: testInfo.outputPath('trace.zip') } : undefined);
    await app.close();
  },

  mainWindow: async ({ electronApp }, use) => {
    const mainWindow = await electronApp.firstWindow();
    await mainWindow.waitForLoadState('domcontentloaded');
    await use(mainWindow);
  },

  // eslint-disable-next-line no-empty-pattern
  tripwire: async ({}, use) => {
    const requests: string[] = [];
    const server: Server = createServer((req, res) => {
      requests.push(req.url ?? '');
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>escaped</h1>');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    await use({ url: `http://127.0.0.1:${port}/`, requests });
    await new Promise<void>((done) => server.close(() => done()));
  },
});

export { expect } from '@playwright/test';
