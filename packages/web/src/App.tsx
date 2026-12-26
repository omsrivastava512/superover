import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { RouteMatch } from './router';
import { LiveSurface } from './live/LiveSurface';

const DemoSurface = lazy(async () => {
  const module = await import('./demo/DemoSurface');
  return { default: module.DemoSurface };
});

export class DemoErrorBoundary extends Component<
  { readonly children: ReactNode },
  { readonly failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <main>
          <h1>Demo unavailable</h1>
          <p role="alert">Unable to load the demo. Reload the page to try again.</p>
          <button type="button" onClick={() => window.location.reload()}>
            Reload demo
          </button>
          <p><a href="/">Return to live match</a></p>
        </main>
      );
    }
    return this.props.children;
  }
}

export interface AppProps {
  readonly route: RouteMatch;
}

export function App({ route }: AppProps) {
  if (route.isDemo) {
    return (
      <DemoErrorBoundary>
        <Suspense fallback={<p>Loading…</p>}>
          <DemoSurface />
        </Suspense>
      </DemoErrorBoundary>
    );
  }
  return <LiveSurface />;
}
