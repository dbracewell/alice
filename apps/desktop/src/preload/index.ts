import { contextBridge, ipcRenderer } from 'electron';
import { IpcChannels } from '@shared/channels';
import type { AliceApi } from './api';

// The only API the renderer gets (electron-security §4). Never expose ipcRenderer or a generic invoke.
const api: AliceApi = {
  app: {
    getVersion: () => ipcRenderer.invoke(IpcChannels.appGetVersion) as Promise<string>,
  },
};

contextBridge.exposeInMainWorld('alice', api);
