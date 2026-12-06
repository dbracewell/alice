import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { IpcChannels } from '@shared/channels';
import { registerAppHandlers } from './app';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const event = (url: string | null) => ({ senderFrame: url === null ? null : { url } }) as unknown as IpcMainInvokeEvent;

let handlers: Map<string, Handler>;
let getVersion: ReturnType<typeof vi.fn<() => string>>;

beforeEach(() => {
  handlers = new Map();
  getVersion = vi.fn(() => '1.2.3');
  registerAppHandlers({
    ipcMain: { handle: (channel: string, h: Handler) => void handlers.set(channel, h) },
    getVersion,
    allowedOrigins: ['app://alice'],
  });
});

const invoke = (e: IpcMainInvokeEvent, ...args: unknown[]) => handlers.get(IpcChannels.appGetVersion)!(e, ...args);

describe('app:getVersion handler', () => {
  it('registers exactly the app:getVersion channel', () => {
    expect([...handlers.keys()]).toEqual(['app:getVersion']);
  });

  it('AC6: returns the version for a trusted sender', () => {
    expect(invoke(event('app://alice/index.html'))).toBe('1.2.3');
    expect(getVersion).toHaveBeenCalledOnce();
  });

  it('AC6: rejects an untrusted origin without calling the delegate', () => {
    expect(() => invoke(event('https://evil.example/'))).toThrow(/untrusted origin/);
    expect(getVersion).not.toHaveBeenCalled();
  });

  it('AC6: rejects a missing sender frame without calling the delegate', () => {
    expect(() => invoke(event(null))).toThrow(/no sender frame/);
    expect(getVersion).not.toHaveBeenCalled();
  });

  it('AC6: rejects unexpected arguments (Zod) without calling the delegate', () => {
    expect(() => invoke(event('app://alice/'), 'extra')).toThrow(ZodError);
    expect(getVersion).not.toHaveBeenCalled();
  });

  it('rejects an invalid result from the delegate', () => {
    getVersion.mockReturnValue('');
    expect(() => invoke(event('app://alice/'))).toThrow(ZodError);
  });
});
