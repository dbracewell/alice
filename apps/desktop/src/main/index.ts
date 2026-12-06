import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, protocol, session } from 'electron';
import { APP_ORIGIN } from '@shared/channels';
import { DEV_CONTENT_SECURITY_POLICY, installCspHeaders } from './csp';
import { registerAppHandlers } from './ipc/app';
import { hardenWebContents } from './navigation';
import { trustedOrigins } from './origins';
import { applyUserDataOverride } from './paths';
import { installPermissionHandlers } from './permissions';
import { APP_SCHEME_PRIVILEGES, createAppProtocolHandler } from './protocol';
import { createSecureWindow } from './window';

// Wiring only: the logic lives in the imported modules and is unit tested there.

const devServerUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;
const allowedOrigins = trustedOrigins(app.isPackaged, devServerUrl);

protocol.registerSchemesAsPrivileged([APP_SCHEME_PRIVILEGES]);
applyUserDataOverride(app, process.env);

app.on('web-contents-created', (_event, contents) => hardenWebContents(contents, allowedOrigins));

function createMainWindow(): BrowserWindow {
  const win = createSecureWindow({
    width: 1100,
    height: 760,
    title: 'ALICE',
    show: false,
    preload: join(__dirname, '../preload/index.js'),
  });
  win.once('ready-to-show', () => win.show());
  void win.loadURL(devServerUrl ?? `${APP_ORIGIN}/index.html`);
  return win;
}

void app.whenReady().then(() => {
  const ses = session.defaultSession;
  installPermissionHandlers(ses);
  if (devServerUrl) installCspHeaders(ses, DEV_CONTENT_SECURITY_POLICY);
  ses.protocol.handle(APP_SCHEME_PRIVILEGES.scheme, createAppProtocolHandler(join(__dirname, '../renderer')));

  registerAppHandlers({ ipcMain, getVersion: () => app.getVersion(), allowedOrigins });
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
