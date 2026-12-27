import { lazy, Suspense } from 'react';
import type { RouteMatch } from './router';
import { LiveSurface } from './live/LiveSurface';

const DemoSurface = lazy(async () => {
  const module = await import('./demo/DemoSurface');
  return { default: module.DemoSurface };
});

export interface AppProps {
  readonly route: RouteMatch;
}

export function App({ route }: AppProps) {
  if (route.isDemo) {
    return (
      <Suspense fallback={<p>Loading…</p>}>
        <DemoSurface />
      </Suspense>
    );
  }
  return <LiveSurface />;
}
