import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/App';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('Theme mode', () => {
  it('defaults to light mode and sets data-theme on documentElement', () => {
    render(<App scenario="connected" />);

    expect(document.documentElement.dataset.theme).toBe('light');
    const toggle = screen.getByRole('button', { name: 'Switch to dark mode' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(toggle.querySelector('svg')).not.toBeNull();
  });

  it('toggles between light and dark mode and persists selection to localStorage', () => {
    render(<App scenario="connected" />);

    const toDark = screen.getByRole('button', { name: 'Switch to dark mode' });
    fireEvent.click(toDark);

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('krikbuzz-theme')).toBe('dark');

    const toLight = screen.getByRole('button', { name: 'Switch to light mode' });
    expect(toLight).toHaveAttribute('aria-pressed', 'true');
    expect(toLight.querySelector('svg')).not.toBeNull();

    fireEvent.click(toLight);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('krikbuzz-theme')).toBe('light');
    expect(
      screen.getByRole('button', { name: 'Switch to dark mode' }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('respects ?theme=dark URL parameter over default and localStorage', () => {
    window.localStorage.setItem('krikbuzz-theme', 'light');
    window.history.replaceState({}, '', '/?theme=dark&scenario=connected');

    render(<App />);

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(
      screen.getByRole('button', { name: 'Switch to light mode' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps aria-live="polite" and role="status" strictly scoped to ConnectionBadge', () => {
    const { container } = render(<App scenario="connected" />);

    const politeRegions = container.querySelectorAll('[aria-live="polite"]');
    expect(politeRegions).toHaveLength(1);
    expect(politeRegions[0]).toHaveAttribute('role', 'status');
    expect(politeRegions[0]).toHaveTextContent('Connected');

    const statusElements = container.querySelectorAll('[role="status"]');
    expect(statusElements).toHaveLength(1);
  });
});
