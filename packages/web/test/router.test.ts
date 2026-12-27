import { describe, expect, it } from 'vitest';
import { matchRoute } from '../src/router';

describe('matchRoute', () => {
  it('matches /demo and /demo/ as the demo surface', () => {
    expect(matchRoute('/demo')).toEqual({ route: 'demo', isDemo: true });
    expect(matchRoute('/demo/')).toEqual({ route: 'demo', isDemo: true });
  });

  it('matches / and unknown paths as production', () => {
    expect(matchRoute('/')).toEqual({ route: 'production', isDemo: false });
    expect(matchRoute('/demo/extra')).toEqual({
      route: 'production',
      isDemo: false,
    });
  });
});
