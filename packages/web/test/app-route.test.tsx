import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

class FakeWebSocket {
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
