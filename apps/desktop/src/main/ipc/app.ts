import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { IpcChannels } from '@shared/channels';
import { IpcSchemas, type IpcResult } from '@shared/ipc-schemas';
import { assertTrustedSender } from './sender';

export interface AppHandlerDeps {
  ipcMain: Pick<IpcMain, 'handle'>;
  getVersion: () => string;
  allowedOrigins: readonly string[];
}

export function registerAppHandlers({ ipcMain, getVersion, allowedOrigins }: AppHandlerDeps): void {
  const channel = IpcChannels.appGetVersion;
  const schema = IpcSchemas[channel];

  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]): IpcResult<typeof channel> => {
    assertTrustedSender(event, allowedOrigins);
    schema.args.parse(args);
    return schema.result.parse(getVersion());
  });
}
