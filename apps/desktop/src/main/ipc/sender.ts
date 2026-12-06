/**
 * Returns `scheme://host[:port]` for a URL.
 * `URL.origin` is "null" for non-special schemes such as app://, so it can't be used here.
 */
export function originOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.host) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export interface SenderEvent {
  senderFrame?: { url: string } | null;
}

/** Throws unless the IPC message comes from a frame on one of the allowed origins. */
export function assertTrustedSender(event: SenderEvent, allowedOrigins: readonly string[]): void {
  const url = event.senderFrame?.url;
  if (!url) throw new Error('IPC rejected: no sender frame');
  const origin = originOf(url);
  if (!origin || !allowedOrigins.includes(origin)) {
    throw new Error(`IPC rejected: untrusted origin ${origin ?? url}`);
  }
}
