import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary';
import { hasOptionalConsent, subscribeCookieConsent } from './lib/cookieConsent';

// Inject optional Cloudflare Web Analytics only when configured via environment
// AND the visitor has explicitly accepted optional cookies.
const cfToken = import.meta.env.VITE_CF_ANALYTICS_TOKEN;
const isTrackableHost =
  typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1' &&
  !window.location.hostname.endsWith('.local');

function injectCloudflareAnalytics() {
  if (!cfToken || !isTrackableHost || !hasOptionalConsent()) return;
  if (document.querySelector('script[src*="cloudflareinsights.com/beacon.min.js"]')) return;
  const beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.setAttribute(
    'data-cf-beacon',
    JSON.stringify({ token: cfToken, spa: true })
  );
  document.body.appendChild(beacon);
}

injectCloudflareAnalytics();
subscribeCookieConsent((status) => {
  if (status === 'accepted') {
    injectCloudflareAnalytics();
  }
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
