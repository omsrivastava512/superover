import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../index.html?raw';
import { App } from '../src/App';
import { DemoSurface } from '../src/demo/DemoSurface';

const EM_DASH = '\u2014';

const sourceFiles = import.meta.glob<string>(
  '../src/**/*.{ts,tsx,css}',
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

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

describe('Global copy rules', () => {
  it('contains no em dash characters in packages/web/index.html or packages/web/src', () => {
    const entries: readonly [string, string][] = [
      ['../index.html', indexHtml],
      ...Object.entries(sourceFiles),
    ];

    expect(entries.length).toBeGreaterThan(10);

    const cssEntries = entries.filter(([path]) => path.endsWith('.css'));
    expect(cssEntries.length).toBeGreaterThan(0);
    const emptyCss = cssEntries
      .filter(([, content]) => content.trim().length === 0)
      .map(([path]) => path);
    expect(emptyCss).toEqual([]);

    const offenders: string[] = [];
    for (const [path, content] of entries) {
      if (content.includes(EM_DASH) || /&mdash;/i.test(content)) {
        offenders.push(path);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('renders no em dash or Commentary pending label across tabs and scenarios', async () => {
    const scenarios = [
      'loading',
      'empty',
      'snapshot-12',
      'reconnecting',
      'connected',
      'error',
    ] as const;

    for (const scenario of scenarios) {
      const { unmount } = render(<DemoSurface scenario={scenario} />);
      expect(document.body.textContent ?? '').not.toContain(EM_DASH);
      expect(document.body.textContent ?? '').not.toMatch(/commentary pending/i);
      unmount();
    }

    render(<DemoSurface scenario="connected" />);
    for (const tabName of ['Live Feed', 'Predict', 'Chat', 'Ask']) {
      fireEvent.click(screen.getByRole('tab', { name: tabName }));
      expect(document.body.textContent ?? '').not.toContain(EM_DASH);
      expect(document.body.textContent ?? '').not.toMatch(/commentary pending/i);
    }
  });

  it('renders production / without em dash or Commentary pending labels', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ balls: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);

    render(<App route={{ route: 'production', isDemo: false }} />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });

    for (const tabName of ['Live Feed', 'Predict', 'Chat', 'Ask']) {
      fireEvent.click(screen.getByRole('tab', { name: tabName }));
      expect(document.body.textContent ?? '').not.toContain(EM_DASH);
      expect(document.body.textContent ?? '').not.toMatch(/commentary pending/i);
    }
  });
});
