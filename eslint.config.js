import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/dev-dist/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['client/src/**/*.{ts,tsx}', 'server/src/**/*.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  // Strict Top-Down Dependency Rule: ui -> service -> data; infra is cross-cutting; shared usable by all
  {
    files: ['client/src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@data/*',
                '**/data/*',
                '**/data/**',
                '../data/*',
                '../data/**',
                '../../data/*',
                '../../data/**',
              ],
              message:
                'Architectural violation: ui.* must not import data.* directly. Go through service.*.',
            },
            {
              group: ['@api/*', '**/api/*', '**/api/**'],
              message: 'Architectural violation: ui.* must not import api.* directly.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['client/src/service/**/*.{ts,tsx}', 'server/src/service/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@ui/*',
                '**/ui/*',
                '**/ui/**',
                '../ui/*',
                '../ui/**',
                '../../ui/*',
                '../../ui/**',
              ],
              message: 'Architectural violation: service.* must not import ui.*.',
            },
            {
              group: [
                '@api/*',
                '**/api/*',
                '**/api/**',
                '../api/*',
                '../api/**',
                '../../api/*',
                '../../api/**',
              ],
              message: 'Architectural violation: service.* must not import api.*.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['client/src/data/**/*.{ts,tsx}', 'server/src/data/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@ui/*',
                '**/ui/*',
                '**/ui/**',
                '../ui/*',
                '../ui/**',
                '../../ui/*',
                '../../ui/**',
                '@service/*',
                '**/service/*',
                '**/service/**',
                '../service/*',
                '../service/**',
                '../../service/*',
                '../../service/**',
              ],
              message: 'Architectural violation: data.* must not import service.* or ui.*.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['client/src/infra/**/*.{ts,tsx}', 'server/src/infra/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@ui/*',
                '**/ui/*',
                '**/ui/**',
                '../ui/*',
                '../ui/**',
                '@service/*',
                '**/service/*',
                '**/service/**',
                '../service/*',
                '../service/**',
                '@data/*',
                '**/data/*',
                '**/data/**',
                '../data/*',
                '../data/**',
              ],
              message:
                'Architectural violation: infra.* is cross-cutting and must not depend on ui.*, service.*, or data.*.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['client/src/shared/**/*.{ts,tsx}', 'server/src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@ui/*',
                '@service/*',
                '@data/*',
                '@infra/*',
                '**/ui/**',
                '**/service/**',
                '**/data/**',
                '**/infra/**',
              ],
              message:
                'Architectural violation: shared models/types must not depend on any application layer.',
            },
          ],
        },
      ],
    },
  },
);
