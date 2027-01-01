import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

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
  vi.unstubAllEnvs();
});

describe('App routing', () => {
  it('renders DemoSurface controls on the demo route', async () => {
    render(<App route={{ route: 'demo', isDemo: true }} />);

    fireEvent.click(await screen.findByText('Demo tools', undefined, { timeout: 5000 }));
    expect(screen.getByRole('button', { name: 'Commit Next Ball' })).toBeInTheDocument();
  });

  it('renders LiveSurface without demo controls on the production route', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ balls: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);

    render(<App route={{ route: 'production', isDemo: false }} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Super\s*Over/ })).toBeInTheDocument();
    });
    expect(screen.queryByText('Demo tools')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Commit Next Ball' })).toBeNull();
  });

  it('never seeds demo fixture messages into the live chat', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ balls: [] }));
    vi.stubGlobal('WebSocket', FakeWebSocket);

    const { container } = render(<App route={{ route: 'production', isDemo: false }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }));

    await waitFor(() => expect(screen.queryByText('Loading chat…')).toBeNull());
    expect(container.querySelector('[data-message-id]')).toBeNull();
    expect(screen.queryByText('Aarav')).toBeNull();
  });

  it('uses backend login, remains a guest on 401, and displays the verified role', async () => {
    const apiBaseUrl = 'https://api.example.test';
    const email = 'admin@example.test';
    const password = 'example-passphrase';
    const admin = { id: 'admin-id', email, name: 'Verified Admin', role: 'admin' };
    vi.stubEnv('VITE_API_BASE_URL', apiBaseUrl);
    vi.stubGlobal('WebSocket', FakeWebSocket);
    let accepted = false;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (url === `${apiBaseUrl}/api/auth/login`) {
        return accepted
          ? Response.json({ token: 'test-access-token', user: admin })
          : Response.json({ error: 'Invalid credentials' }, { status: 401 });
      }
      return Response.json({ balls: [] });
    });

    render(<App route={{ route: 'production', isDemo: false }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: password } });
    const workspace = within(screen.getByTestId('auth-workspace'));
    fireEvent.click(workspace.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or passphrase');
    expect(screen.queryByTestId('auth-signed-in')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`${apiBaseUrl}/api/auth/login`, expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }));

    accepted = true;
    fireEvent.click(workspace.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByTestId('auth-signed-in')).toHaveTextContent('Verified Admin');
    expect(screen.getByTestId('auth-demo-badge')).toHaveTextContent('Admin');
    expect(screen.queryByTestId('auth-role-badge')).toBeNull();
    expect(screen.queryByText(/Signed in as/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(screen.queryByTestId('auth-signed-in')).not.toBeInTheDocument();
  });

  it('uses backend signup and fails closed when the response has no token', async () => {
    const apiBaseUrl = 'https://api.example.test';
    const name = 'New Fan';
    const email = 'fan@example.test';
    const password = 'example-passphrase';
    vi.stubEnv('VITE_API_BASE_URL', apiBaseUrl);
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (url === `${apiBaseUrl}/api/auth/signup`) {
        return Response.json({ user: { id: 'fan-id', email, name, role: 'fan' } }, { status: 201 });
      }
      return Response.json({ balls: [] });
    });

    render(<App route={{ route: 'production', isDemo: false }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Sign up' }));
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: name } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Authentication is unavailable');
    expect(screen.queryByTestId('auth-signed-in')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`${apiBaseUrl}/api/auth/signup`, expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }));
  });
});
