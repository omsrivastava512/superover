import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Theme mode', () => {
  it('defaults to dark mode and sets data-theme on documentElement', () => {
    render(<DemoSurface scenario="connected" />);

    expect(document.documentElement.dataset.theme).toBe('dark');
    const toggle = screen.getByRole('button', { name: 'Switch to light mode' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle.querySelector('svg')).not.toBeNull();
  });

  it('toggles between dark and light mode and persists selection to localStorage', () => {
    render(<DemoSurface scenario="connected" />);

    const toLight = screen.getByRole('button', { name: 'Switch to light mode' });
    fireEvent.click(toLight);

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('superover-theme')).toBe('light');

    const toDark = screen.getByRole('button', { name: 'Switch to dark mode' });
    expect(toDark).toHaveAttribute('aria-pressed', 'false');
    expect(toDark.querySelector('svg')).not.toBeNull();

    fireEvent.click(toDark);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('superover-theme')).toBe('dark');
    expect(
      screen.getByRole('button', { name: 'Switch to light mode' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('respects ?theme=dark URL parameter over default and localStorage', () => {
    window.localStorage.setItem('superover-theme', 'light');
    window.history.replaceState({}, '', '/?theme=dark');

    render(<DemoSurface scenario="connected" />);

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(
      screen.getByRole('button', { name: 'Switch to light mode' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('respects ?theme=light URL parameter over localStorage dark, including trim and case', () => {
    window.localStorage.setItem('superover-theme', 'dark');
    window.history.replaceState({}, '', '/?theme=%20LIGHT%20');

    render(<DemoSurface scenario="connected" />);

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(
      screen.getByRole('button', { name: 'Switch to dark mode' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('defaults LiveSurface to dark mode and honors ?theme=light', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ balls: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);

    const { unmount } = render(<LiveSurface />);
    expect(document.documentElement.dataset.theme).toBe('dark');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });
    unmount();

    window.localStorage.setItem('superover-theme', 'dark');
    window.history.replaceState({}, '', '/?theme=light');
    render(<LiveSurface />);
    expect(document.documentElement.dataset.theme).toBe('light');
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });
  });

  it('keeps prediction feedback empty until the user submits', () => {
    const { container } = render(<DemoSurface scenario="connected" />);

    const politeRegions = container.querySelectorAll('[aria-live="polite"]');
    expect(politeRegions).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Connected');
    expect(screen.getByTestId('prediction-toasts')).not.toHaveTextContent(/./);

    const statusElements = container.querySelectorAll('[role="status"]');
    expect(statusElements).toHaveLength(1);
  });
});
