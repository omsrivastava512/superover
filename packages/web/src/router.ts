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
