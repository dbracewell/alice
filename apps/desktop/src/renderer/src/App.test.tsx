import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AliceApi } from '../../preload/api';
import { App } from './App';

const apiWith = (getVersion: () => Promise<string>): AliceApi => ({ app: { getVersion } });

describe('App', () => {
  it('AC2: shows the ALICE placeholder and the version from the main process', async () => {
    const getVersion = vi.fn(() => Promise.resolve('0.1.0'));
    render(<App api={apiWith(getVersion)} />);
    expect(screen.getByRole('heading', { name: 'ALICE' })).toBeInTheDocument();
    expect(await screen.findByText('Version 0.1.0')).toBeInTheDocument();
    expect(getVersion).toHaveBeenCalled();
  });

  it('shows a loading state before the version arrives', () => {
    render(<App api={apiWith(() => new Promise(() => {}))} />);
    expect(screen.getByTestId('app-version')).toHaveTextContent('Loading…');
  });

  it('shows a fallback when the version request fails', async () => {
    render(<App api={apiWith(() => Promise.reject(new Error('IPC rejected')))} />);
    expect(await screen.findByText('Version unavailable')).toBeInTheDocument();
  });

  it('ignores a late response after unmount', async () => {
    let resolve!: (v: string) => void;
    const { unmount } = render(<App api={apiWith(() => new Promise((r) => (resolve = r)))} />);
    unmount();
    resolve('9.9.9');
    await Promise.resolve();
    expect(screen.queryByText('Version 9.9.9')).not.toBeInTheDocument();
  });
});
