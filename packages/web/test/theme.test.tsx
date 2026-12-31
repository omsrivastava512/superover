import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoSurface } from '../src/demo/DemoSurface';
import { LiveSurface } from '../src/live/LiveSurface';

class FakeWebSocket {
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Surface navigation', () => {
  it('links Demo back to Live', () => {
    render(<DemoSurface />);
    expect(screen.getByRole('link', { name: 'Live' })).toHaveAttribute('href', '/');
  });

  it('links Live to Demo', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ balls: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);

    render(<LiveSurface />);
    expect(screen.getByRole('link', { name: 'Demo' })).toHaveAttribute('href', '/demo');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });
  });
});
