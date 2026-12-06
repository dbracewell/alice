import { useEffect, useState } from 'react';
import type { AliceApi } from '../../preload/api';

type VersionState = { status: 'loading' } | { status: 'ready'; version: string } | { status: 'error' };

export function App({ api }: { api: AliceApi }) {
  const [state, setState] = useState<VersionState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    api.app.getVersion().then(
      (version) => active && setState({ status: 'ready', version }),
      () => active && setState({ status: 'error' }),
    );
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <main className="placeholder">
      <h1>ALICE</h1>
      <p className="tagline">Your personal AI agent</p>
      <p className="version" data-testid="app-version">
        {state.status === 'ready' && `Version ${state.version}`}
        {state.status === 'loading' && 'Loading…'}
        {state.status === 'error' && 'Version unavailable'}
      </p>
    </main>
  );
}
