import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, DemoErrorBoundary } from '../src/App';

vi.mock('../src/demo/DemoSurface', () => {
  throw new Error('Simulated demo chunk failure');
});

vi.mock('../src/live/LiveSurface', () => ({
  LiveSurface: () => <p>Live match surface</p>,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Demo route error boundary', () => {
  it('contains a rejected lazy import and provides recovery actions', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<App route={{ route: 'demo', isDemo: true }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the demo.');
    expect(screen.getByRole('button', { name: 'Reload demo' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Return to live match' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('Simulated demo chunk failure')).not.toBeInTheDocument();
  });

  it('contains a synchronous descendant rendering failure', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function BrokenDemo(): never {
      throw new Error('Simulated render failure');
    }
    render(<DemoErrorBoundary><BrokenDemo /></DemoErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to load the demo.');
  });

  it('leaves the production route independent of demo failures', () => {
    render(<App route={{ route: 'production', isDemo: false }} />);
    expect(screen.getByText('Live match surface')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
