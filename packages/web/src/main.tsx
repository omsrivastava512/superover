import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { matchRoute } from './router';
import { App } from './App';
import './styles.css';

const rootElement = document.getElementById('root');

if (rootElement === null) {
  throw new Error('Root element #root not found.');
}

const route = matchRoute(window.location.pathname);

createRoot(rootElement).render(
  <StrictMode>
    <App route={route} />
  </StrictMode>,
);
