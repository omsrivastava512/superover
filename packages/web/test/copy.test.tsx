import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import { App } from '../src/App';

const EM_DASH = '\u2014';

const sourceFiles = import.meta.glob<string>(
  '../src/**/*.{ts,tsx,css}',
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('Global copy rules', () => {
  it('contains no em dash characters in packages/web/index.html or packages/web/src', () => {
    const entries: readonly [string, string][] = [
      ['../index.html', indexHtml],
      ...Object.entries(sourceFiles),
    ];

    expect(entries.length).toBeGreaterThan(10);

    const offenders: string[] = [];
    for (const [path, content] of entries) {
      if (content.includes(EM_DASH) || /&mdash;/i.test(content)) {
        offenders.push(path);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('renders no em dash or Commentary pending label across tabs and scenarios', () => {
    const scenarios = [
      'loading',
      'empty',
      'snapshot-12',
      'reconnecting',
      'connected',
      'error',
    ] as const;

    for (const scenario of scenarios) {
      const { unmount } = render(<App scenario={scenario} />);
      expect(document.body.textContent ?? '').not.toContain(EM_DASH);
      expect(document.body.textContent ?? '').not.toMatch(/commentary pending/i);
      unmount();
    }

    render(<App scenario="connected" />);
    for (const tabName of ['Live Feed', 'Predict', 'Chat', 'Ask']) {
      fireEvent.click(screen.getByRole('tab', { name: tabName }));
      expect(document.body.textContent ?? '').not.toContain(EM_DASH);
      expect(document.body.textContent ?? '').not.toMatch(/commentary pending/i);
    }
  });
});
