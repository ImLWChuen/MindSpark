import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GlobalErrorBoundary } from '@infra/error_handling/index.js';
import { App } from './App.js';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlobalErrorBoundary>
      <App />
    </GlobalErrorBoundary>
  </StrictMode>,
);
