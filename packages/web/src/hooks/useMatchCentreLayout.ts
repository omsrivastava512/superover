import { useCallback, useEffect, useId, useRef, useState } from 'react';

export type MatchCentreTab = 'feed' | 'predictions' | 'chat' | 'ask' | 'leaderboard';

const DESKTOP_BREAKPOINT = 900;

const MOBILE_TABS: readonly MatchCentreTab[] = [
  'feed',
  'predictions',
  'chat',
  'ask',
];

const DEMO_TABS: readonly MatchCentreTab[] = [...MOBILE_TABS, 'leaderboard'];

const DESKTOP_TABS: readonly MatchCentreTab[] = ['feed', 'chat', 'ask'];
const DEMO_DESKTOP_TABS: readonly MatchCentreTab[] = [...DESKTOP_TABS, 'leaderboard'];

function getInitialDesktop(): boolean {
  if (
    typeof window === 'undefined' ||
    !window.matchMedia ||
    typeof window.matchMedia !== 'function'
  ) {
    return false;
  }
  try {
    return window.matchMedia(`(min-width: ${DESKTOP_BREAKPOINT}px)`).matches;
  } catch {
    return false;
  }
}

export interface UseMatchCentreLayoutResult {
  readonly isDesktop: boolean;
  readonly visibleTabs: readonly MatchCentreTab[];
  readonly activeTab: MatchCentreTab;
  readonly setActiveTab: (tab: MatchCentreTab) => void;
  readonly tabPanelId: string;
  readonly activeTabButtonId: string;
  readonly navBaseId: string;
  readonly tabButtonRefs: React.MutableRefObject<
    Partial<Record<MatchCentreTab, HTMLButtonElement | null>>
  >;
}

export function useMatchCentreLayout(
  initialTab: MatchCentreTab = 'feed',
  includeLeaderboard = false,
): UseMatchCentreLayoutResult {
  const navBaseId = useId();
  const [isDesktop, setIsDesktop] = useState<boolean>(getInitialDesktop);
  const [activeTab, setActiveTabRaw] = useState<MatchCentreTab>(() =>
    getInitialDesktop() && initialTab === 'predictions' ? 'feed' : initialTab,
  );

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !window.matchMedia ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    try {
      const mql = window.matchMedia(`(min-width: ${DESKTOP_BREAKPOINT}px)`);
      const applyMatch = (matches: boolean) => {
        setIsDesktop(matches);
        if (matches) {
          setActiveTabRaw((prev) => (prev === 'predictions' ? 'feed' : prev));
        }
      };

      applyMatch(mql.matches);
      const handler = (event: MediaQueryListEvent) => applyMatch(event.matches);

      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handler);
        return () => mql.removeEventListener('change', handler);
      }
      mql.addListener(handler);
      return () => mql.removeListener(handler);
    } catch {
      return;
    }
  }, []);

  const setActiveTab = useCallback(
    (tab: MatchCentreTab) => {
      if (tab === 'predictions' && isDesktop) {
        return;
      }
      setActiveTabRaw(tab);
    },
    [isDesktop],
  );

  const effectiveActiveTab =
    isDesktop && activeTab === 'predictions' ? 'feed' : activeTab;

  const visibleTabs = isDesktop
    ? (includeLeaderboard ? DEMO_DESKTOP_TABS : DESKTOP_TABS)
    : (includeLeaderboard ? DEMO_TABS : MOBILE_TABS);

  const tabPanelId = `${navBaseId}-panel`;
  const activeTabButtonId = `${navBaseId}-tab-${effectiveActiveTab}`;

  const tabButtonRefs =
    useRef<Partial<Record<MatchCentreTab, HTMLButtonElement | null>>>({});

  return {
    isDesktop,
    visibleTabs,
    activeTab: effectiveActiveTab,
    setActiveTab,
    tabPanelId,
    activeTabButtonId,
    navBaseId,
    tabButtonRefs,
  };
}
