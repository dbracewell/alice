import { describe, expect, it, vi } from 'vitest';
import { type HardenableContents, hardenWebContents, isAllowedNavigation } from './navigation';

const ALLOWED = ['app://alice'];

describe('isAllowedNavigation', () => {
  it.each([
    ['app://alice/index.html', true],
    ['app://alice/other', true],
    ['https://example.com', false],
    ['app://evil/', false],
    ['file:///etc/passwd', false],
    ['javascript:alert(1)', false],
    ['garbage', false],
  ])('%s → %s', (url, allowed) => {
    expect(isAllowedNavigation(url, ALLOWED)).toBe(allowed);
  });
});

function fakeContents() {
  const listeners = new Map<string, (...args: unknown[]) => void>();
  let openHandler: ((d: { url: string }) => { action: 'deny' }) | undefined;
  const contents = {
    on: (name: string, l: (...args: unknown[]) => void) => listeners.set(name, l),
    setWindowOpenHandler: (h: typeof openHandler) => (openHandler = h),
  } as unknown as HardenableContents;
  const fire = (name: string, ...args: unknown[]) => {
    const event = { preventDefault: vi.fn() };
    listeners.get(name)!(event, ...args);
    return event.preventDefault;
  };
  return { contents, fire, open: (url: string) => openHandler!({ url }) };
}

describe('hardenWebContents', () => {
  it.each(['will-navigate', 'will-redirect'])('AC5: %s blocks external URLs', (name) => {
    const { contents, fire } = fakeContents();
    hardenWebContents(contents, ALLOWED);
    expect(fire(name, 'https://example.com/')).toHaveBeenCalled();
  });

  it.each(['will-navigate', 'will-redirect'])('%s allows the app origin', (name) => {
    const { contents, fire } = fakeContents();
    hardenWebContents(contents, ALLOWED);
    expect(fire(name, 'app://alice/index.html')).not.toHaveBeenCalled();
  });

  it('AC5: denies every window.open', () => {
    const { contents, open } = fakeContents();
    hardenWebContents(contents, ALLOWED);
    expect(open('https://example.com')).toEqual({ action: 'deny' });
    expect(open('app://alice/index.html')).toEqual({ action: 'deny' });
  });

  it('blocks <webview> attachment', () => {
    const { contents, fire } = fakeContents();
    hardenWebContents(contents, ALLOWED);
    expect(fire('will-attach-webview')).toHaveBeenCalled();
  });
});
