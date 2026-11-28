import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { tokenStorage } from '../src/infra/authentication/index.js';

beforeEach(() => {
  tokenStorage.clear();
});

afterEach(() => {
  cleanup();
});
