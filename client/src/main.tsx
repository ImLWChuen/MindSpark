import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource/opendyslexic/400.css';
import '@fontsource/opendyslexic/700.css';
import '@ui/styles/tokens.css';
import '@ui/styles/sensory-themes.css';
import '@ui/styles/liquid-glass.css';
import '@ui/styles/microinteractions.css';
import { GlobalErrorBoundary } from '@infra/error_handling/index.js';
import { createSwReloadGuard } from '@shared/utils/swUpdateGuard.js';
import { App } from './App.js';

// Automatically check for and apply updated PWA deployments while protecting active learning
// sessions on iOS/iPadOS Safari from mid-lesson reloads.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const swReloadGuard = createSwReloadGuard({
    hadController: Boolean(navigator.serviceWorker.controller),
    onReload: () => window.location.reload(),
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    swReloadGuard.handleControllerChange();
  });

  const checkForAppUpdate = () => {
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.update())
      .catch(() => {
        // Non-blocking: ignore offline or unsupported SW update checks
      });
  };

  window.addEventListener('load', checkForAppUpdate);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForAppUpdate();
    }
  });
  window.addEventListener('online', checkForAppUpdate);
  window.setInterval(checkForAppUpdate, 60_000);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlobalErrorBoundary>
      <App />
    </GlobalErrorBoundary>
  </StrictMode>,
);
