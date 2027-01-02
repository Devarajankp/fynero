import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/instrument-sans/latin-400.css';
import '@fontsource/instrument-sans/latin-500.css';
import '@fontsource/instrument-sans/latin-600.css';
import '@fontsource/instrument-sans/latin-700.css';
import '@fontsource/noto-sans/latin-ext-500.css'; // only here for the rupee sign, which Instrument Sans does not have
import '@fontsource/noto-sans/latin-ext-600.css';
import './styles/app.css';
import './styles/arc.css';
import './styles/arc-cards.css';
import './styles/arc-insights.css';
import './styles/arc-settings.css';
import './styles/arc-people.css';
import './styles/arc-desktop.css';
import App from './App';
import { Opening } from './components/Fx';
import { watchForUpdates } from './lib/update';
import { asset } from './lib/edition';
import { NATIVE, wireBackButton } from './lib/native';

createRoot(document.getElementById('root')!).render(<StrictMode><App /><Opening /></StrictMode>);

if (NATIVE) void wireBackButton();

if ('serviceWorker' in navigator && import.meta.env.PROD && !NATIVE) {
  window.addEventListener('load', () => {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register(asset('sw.js')).then(watchForUpdates).catch((e) => console.warn('SW registration failed', e));
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (had && !reloaded) { reloaded = true; location.reload(); } // new version took over
    });
  });
}
