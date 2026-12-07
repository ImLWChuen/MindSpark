import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@ui/styles/tokens.css';
import {
  applyAccessibilitySettings,
  loadAccessibilitySettings,
} from '@infra/configuration/index.js';
import { GlobalErrorBoundary } from '@infra/error_handling/index.js';
import { App } from './App.js';

applyAccessibilitySettings(loadAccessibilitySettings());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlobalErrorBoundary>
      <App />
    </GlobalErrorBoundary>
  </StrictMode>,
);
