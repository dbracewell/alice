import { z } from 'zod';
import { IpcChannels } from './channels';

/**
 * Zod schemas for each channel's arguments (as the tuple passed to the handler)
 * and its result. Every handler parses its arguments with these before using them.
 */
export const IpcSchemas = {
  [IpcChannels.appGetVersion]: {
    args: z.tuple([]),
    result: z.string().min(1),
  },
} as const;

export type IpcResult<C extends keyof typeof IpcSchemas> = z.infer<(typeof IpcSchemas)[C]['result']>;
