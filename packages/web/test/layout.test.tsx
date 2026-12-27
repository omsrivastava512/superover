import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoSurface } from '../src/demo/DemoSurface';
import { useMatchCentreLayout } from '../src/hooks/useMatchCentreLayout';
import { LiveSurface } from '../src/live/LiveSurface';

const ORIGINAL_MATCH_MEDIA = Object.getOwnPropertyDescriptor(
  window,
  'matchMedia',
);

type MediaChangeListener = (event: MediaQueryListEvent) => void;

interface MockMatchMediaController {
  setMatches(next: boolean): void;
}

function mockMatchMedia(initialMatches: boolean): MockMatchMediaController {
  let matches = initialMatches;
  const listeners = new Set<MediaChangeListener>();

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      media: query,
      get matches() {
        return matches;
      },
      addEventListener: (_event: string, handler: MediaChangeListener) => {
        listeners.add(handler);
      },
      removeEventListener: (_event: string, handler: MediaChangeListener) => {
        listeners.delete(handler);
      },
      addListener: (handler: MediaChangeListener) => {
        listeners.add(handler);
      },
      removeListener: (handler: MediaChangeListener) => {
        listeners.delete(handler);
      },
      onchange: null,
      dispatchEvent: () => true,
    }),
  });

  return {
    setMatches(next: boolean) {
      matches = next;
      const event = { matches: next } as MediaQueryListEvent;
      act(() => {
        for (const listener of listeners) {
          listener(event);
        }
      });
    },
  };
}

class FakeWebSocket {
  addEventListener(): void {}
  removeEventListener(): void {}
  close(): void {}
}

function mockLiveGlobals(): void {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ balls: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('WebSocket', FakeWebSocket);
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (ORIGINAL_MATCH_MEDIA !== undefined) {
    Object.defineProperty(window, 'matchMedia', ORIGINAL_MATCH_MEDIA);
  } else {
    delete (window as { matchMedia?: unknown }).matchMedia;
  }
});

describe('Match centre layout - desktop (>= 900px)', () => {
  it('uses a prediction sidebar on desktop and shows standings only on Leaderboard', () => {
    mockMatchMedia(true);
    render(<DemoSurface scenario="connected" />);

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent?.trim())).toEqual([
      'Live Feed', 'Chat', 'Ask', 'Leaderboard',
    ]);
    expect(screen.queryByRole('tab', { name: 'Predict' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('complementary', { name: 'Predictions' })).getByTestId('predictions-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('leaderboard-table')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Leaderboard' }));
    expect(screen.getAllByTestId('leaderboard-table')).toHaveLength(1);
    expect(screen.getByTestId('predictions-panel')).not.toBeVisible();
    fireEvent.click(screen.getByText('Demo tools'));
    const tools = screen.getByRole('group', { name: 'Leaderboard view' });
    fireEvent.click(within(tools).getByRole('button', { name: 'Empty' }));
    expect(screen.getByTestId('leaderboard-empty')).toBeInTheDocument();
  });

  it('keeps connection status scoped and the desktop demo toast channel quiet on load', async () => {
    mockMatchMedia(true);

    const { container, unmount } = render(<DemoSurface scenario="connected" />);
    const demoPolite = container.querySelectorAll('[aria-live="polite"]');
    expect(demoPolite).toHaveLength(1);
    expect(container.querySelector('.connection-badge')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('prediction-toasts')).not.toHaveTextContent(/./);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    unmount();

    mockLiveGlobals();
    const liveResult = render(<LiveSurface />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });
    const livePolite = liveResult.container.querySelectorAll('[aria-live="polite"]');
    expect(livePolite).toHaveLength(1);
    expect(livePolite[0]).toHaveClass('connection-badge');
    expect(liveResult.container.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('moves prediction from the mobile tab to the desktop sidebar', () => {
    const mql = mockMatchMedia(false);
    render(<DemoSurface scenario="connected" />);
    const predictTab = screen.getByRole('tab', { name: 'Predict' });
    fireEvent.click(predictTab);
    const radio = screen.getByLabelText('11+ runs');
    fireEvent.click(radio);
    mql.setMatches(true);
    expect(screen.queryByRole('tab', { name: 'Predict' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Live Feed' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('complementary', { name: 'Predictions' })).toBeInTheDocument();
    expect(radio).toBeChecked();
  });

  it('includes Chat and Leaderboard in desktop keyboard navigation', () => {
    mockMatchMedia(true);
    render(<DemoSurface scenario="connected" />);

    const feedTab = screen.getByRole('tab', { name: 'Live Feed' });
    const chatTab = screen.getByRole('tab', { name: 'Chat' });
    const leaderboardTab = screen.getByRole('tab', { name: 'Leaderboard' });
    feedTab.focus();
    fireEvent.keyDown(feedTab, { key: 'ArrowRight' });
    expect(chatTab).toHaveFocus();
    expect(chatTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(chatTab, { key: 'End' });
    expect(leaderboardTab).toHaveFocus();
    expect(leaderboardTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(leaderboardTab, { key: 'Home' });
    expect(feedTab).toHaveFocus();
    fireEvent.keyDown(feedTab, { key: 'ArrowLeft' });
    expect(leaderboardTab).toHaveFocus();
  });

  it('keeps tab and tabpanel ARIA IDs stable across live ball commits', async () => {
    mockMatchMedia(true);

    render(<DemoSurface scenario="live" />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Connected');
    });

    const feedTab = screen.getByRole('tab', { name: 'Live Feed' });
    const panel = screen.getByRole('tabpanel');
    const initialTabId = feedTab.id;
    const initialControls = feedTab.getAttribute('aria-controls');
    const initialPanelId = panel.id;
    const initialLabelledBy = panel.getAttribute('aria-labelledby');

    expect(initialTabId.length).toBeGreaterThan(0);
    expect(initialControls).toBe(initialPanelId);
    expect(initialLabelledBy).toBe(initialTabId);

    fireEvent.click(screen.getByText('Demo tools'));
    fireEvent.click(screen.getByRole('button', { name: 'Commit Next Ball' }));
    expect(screen.getByTestId('score-value')).toHaveTextContent('11/1');

    expect(screen.getByRole('tab', { name: 'Live Feed' }).id).toBe(initialTabId);
    expect(
      screen.getByRole('tab', { name: 'Live Feed' }).getAttribute('aria-controls'),
    ).toBe(initialControls);
    expect(screen.getByRole('tabpanel').id).toBe(initialPanelId);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(
      initialLabelledBy,
    );
  });

  it('blocks setActiveTab("predictions") and clamps initial predictions tab on desktop', () => {
    mockMatchMedia(true);

    const { result } = renderHook(() => useMatchCentreLayout('predictions'));
    expect(result.current.isDesktop).toBe(true);
    expect(result.current.activeTab).toBe('feed');

    act(() => {
      result.current.setActiveTab('chat');
    });
    expect(result.current.activeTab).toBe('chat');

    act(() => {
      result.current.setActiveTab('predictions');
    });
    expect(result.current.activeTab).toBe('chat');
  });

  it('renders desktop layout on LiveSurface without act warnings', async () => {
    mockLiveGlobals();
    mockMatchMedia(true);

    render(<LiveSurface />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });

    expect(screen.queryByRole('tab', { name: 'Predict' })).toBeNull();
    expect(
      screen.getByRole('complementary', { name: 'Predictions' }),
    ).toBeInTheDocument();
  });
});

describe('Match centre layout - mobile (< 900px) and resize', () => {
  it('shows all five tabs including Predict and renders no sidebar on mobile', () => {
    mockMatchMedia(false);

    render(<DemoSurface scenario="connected" />);

    expect(screen.getByRole('tab', { name: 'Live Feed' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Predict' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Chat' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Ask' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Leaderboard' })).toBeInTheDocument();
    expect(document.querySelector('.match-centre-sidebar')).toBeNull();
    expect(document.querySelector('.match-centre-grid')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    expect(screen.getAllByTestId('predictions-panel')).toHaveLength(1);
    expect(screen.getByTestId('predictions-panel')).toHaveTextContent(
      'Runs in Over 3',
    );
  });

  it('clears active Predict tab on mobile -> desktop resize and keeps feed mounted across 900px on LiveSurface', async () => {
    mockLiveGlobals();
    const mql = mockMatchMedia(false);

    render(<LiveSurface />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });

    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    expect(screen.getByRole('tab', { name: 'Predict' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    mql.setMatches(true);
    expect(screen.queryByRole('tab', { name: 'Predict' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Live Feed' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByRole('complementary', { name: 'Predictions' }),
    ).toBeInTheDocument();

    const feedNode = screen.getByRole('region', { name: 'Live feed' });

    mql.setMatches(false);
    expect(screen.getByRole('tab', { name: 'Live Feed' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(document.querySelector('.match-centre-sidebar')).toBeNull();
    expect(screen.getByRole('region', { name: 'Live feed' })).toBe(feedNode);
  });

  it('renders mobile layout on LiveSurface without act warnings', async () => {
    mockLiveGlobals();
    mockMatchMedia(false);

    render(<LiveSurface />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Connected|Connecting/);
    });

    expect(screen.getByRole('tab', { name: 'Predict' })).toBeInTheDocument();
    expect(document.querySelector('.match-centre-sidebar')).toBeNull();
  });
});

describe('Match centre layout - matchMedia fallback', () => {
  it('defaults to mobile layout when matchMedia is missing', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: undefined,
    });

    render(<DemoSurface scenario="connected" />);

    expect(screen.getByRole('tab', { name: 'Predict' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Live Feed' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Chat' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Ask' })).toBeInTheDocument();
    expect(document.querySelector('.match-centre-sidebar')).toBeNull();
    expect(document.querySelector('.match-centre-grid')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Predict' }));
    expect(screen.getAllByTestId('predictions-panel')).toHaveLength(1);
  });
});
