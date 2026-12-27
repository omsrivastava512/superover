import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { resolveLiveTransportOptions } from '../src/live-transport';

class FakeWebSocket {
  static urls: string[] = [];
  constructor(url: string) { FakeWebSocket.urls.push(url); }
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  FakeWebSocket.urls = [];
});

describe('App routing', () => {
  it('renders DemoSurface controls on the demo route', async () => {
    render(<App route={{ route: 'demo', isDemo: true }} />);

    fireEvent.click(await screen.findByText('Demo tools & registry notes'));
    expect(screen.getByRole('button', { name: 'Commit Next Ball' })).toBeInTheDocument();
  });

  it('renders LiveSurface without demo controls on the production route', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ balls: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);

    render(<App route={{ route: 'production', isDemo: false }} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Super\s*Over/ })).toBeInTheDocument();
    });
    expect(screen.queryByText('Demo tools & registry notes')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Commit Next Ball' })).toBeNull();
  });
});

describe('live deployment configuration', () => {
  it('uses same-origin production defaults rather than visitor localhost', () => {
    expect(resolveLiveTransportOptions({ development: false, origin: 'https://score.example' })).toEqual({
      apiBaseUrl: 'https://score.example', matchId: 'demo',
    });
  });

  it('preserves local development defaults and handles blank settings', () => {
    expect(resolveLiveTransportOptions({
      development: true, origin: 'http://localhost:5173', apiBaseUrl: '  ', matchId: ' ',
    })).toEqual({ apiBaseUrl: 'http://localhost:5198', matchId: 'demo' });
  });

  it('uses configured backend and match for HTTP and secure WebSocket on the live route', async () => {
    vi.stubEnv('VITE_API_BASE_URL', ' https://api.example/ ');
    vi.stubEnv('VITE_MATCH_ID', ' match/42 ');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ balls: [] }), { status: 200 }),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);
    render(<App route={{ route: 'production', isDemo: false }} />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('https://api.example/api/matches/match%2F42/balls?since=0');
      expect(FakeWebSocket.urls).toContain('wss://api.example/ws?matchId=match%2F42&since=0');
    });
  });
});
