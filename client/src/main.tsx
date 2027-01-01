import './cardMotion';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

if (import.meta.env.MODE === 'desktop') document.documentElement.classList.add('windows-app')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Registers the service worker so the site qualifies as an installable app (Android "Add to Home
// screen" / desktop Chrome install, and shows up as a real app icon with no browser address bar).
// It only caches the static build files; API calls and navigation always go live - see public/sw.js.
if (import.meta.env.MODE !== 'desktop' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
