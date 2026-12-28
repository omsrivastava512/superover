import type { MouseEvent } from 'react';

export type RouteName = 'production' | 'demo';

export interface RouteMatch {
  readonly route: RouteName;
  readonly isDemo: boolean;
}

export function matchRoute(pathname: string): RouteMatch {
  if (pathname === '/demo' || pathname === '/demo/') {
    return { route: 'demo', isDemo: true };
  }
  return { route: 'production', isDemo: false };
}

export function navigateToRoute(event: MouseEvent<HTMLAnchorElement>) {
  if (
    event.defaultPrevented || event.button !== 0 ||
    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
  ) {
    return;
  }

  event.preventDefault();
  window.history.pushState(null, '', event.currentTarget.href);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}
