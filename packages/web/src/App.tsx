import { Component, lazy, Suspense, type ReactNode } from 'react';
import { ImpactDelivery } from './components/ImpactDelivery';
import { Scoreboard } from './components/Scoreboard';
import { initialScoreboardState } from './reducer';
import { navigateToRoute, type RouteMatch } from './router';
import { LiveSurface } from './live/LiveSurface';
import './styles/redline.css';

const LOADING_SHELL_STATE = initialScoreboardState();

function DemoLoadingShell() {
  return (
    <div className="app-frame redline-demo">
      <header className="mast">
        <div className="app-shell mast__inner">
          <div className="mast__identity">
            <h1 className="mast__title">Super<span>Over</span></h1>
          </div>
        </div>
      </header>
      <main className="app-shell app-main">
        <Scoreboard state={LOADING_SHELL_STATE} onRetry={() => {}} />
        <ImpactDelivery
          ball={undefined}
          variant={undefined}
          animate={false}
          preview={false}
          playbackKey={0}
        />
        <p className="sr-only">Loading…</p>
      </main>
    </div>
  );
}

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
          <p><a href="/" onClick={navigateToRoute}>Return to live match</a></p>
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
        <Suspense fallback={<DemoLoadingShell />}>
          <DemoSurface />
        </Suspense>
      </DemoErrorBoundary>
    );
  }
  return <LiveSurface />;
}
