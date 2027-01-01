import { defineConfig, globalIgnores } from 'eslint/config';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default defineConfig(
  globalIgnores([
    '**/dist/**',
    '**/coverage/**',
    '**/test-results/**',
    '**/playwright-report/**',
    '**/.vite/**',
    'tests/fixtures/.e2e-variants/**',
  ]),

  js.configs.recommended,
  tseslint.configs.recommended,
  svelte.configs.recommended,

  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },

  // Svelte components author their <script lang="ts"> in TypeScript.
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },

  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrors: 'none',
        },
      ],
      // LMS adapters deliberately swallow GetLastError/GetErrorString throws.
      'no-empty': ['error', { allowEmptyCatch: true }],
      // `const engine = this` lets object-literal getters reach the class
      // instance's reactive private state.
      '@typescript-eslint/no-this-alias': [
        'error',
        { allowedNames: ['engine'] },
      ],
      // The runtime drives reactivity with explicit `version` counters and
      // reaches for SvelteMap/SvelteSet only where collection *contents* must
      // be reactive. The remaining plain Map/Set are local computation or
      // non-reactive bookkeeping, which this rule can't distinguish.
      'svelte/prefer-svelte-reactivity': 'off',
      // An untyped button submits any <form> an author puts it in.
      'svelte/button-has-type': 'error',
      // The default also skips $derived.
      'svelte/prefer-const': ['error', { excludedRunes: ['$props'] }],
    },
  },

  // Type-aware linting is scoped to the shipped source the package tsconfigs
  // cover, including the `.svelte.ts` reactive runtime modules. The payoff is
  // no-floating-promises: a dropped await on a SCORM/cmi5 commit is a silent
  // tracking-corruption bug. Type info inside `.svelte` component markup needs
  // a svelte.config.js the build doesn't otherwise require, so async LMS work
  // is kept in these `.ts`/`.svelte.ts` modules where the rule reaches it.
  {
    files: ['packages/*/src/**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.svelte'],
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },

  // A stray console.log in the runtime ships to the learner's browser, so flag it.
  {
    files: ['packages/tessera-learn/src/runtime/**/*.{ts,svelte}'],
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },

  {
    files: ['packages/tessera-learn/src/components/**/*.{ts,svelte}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex:
                '^(?!\\.\\./runtime/hooks\\.svelte\\.js$|\\.\\./shared/(?!.*\\.\\./)).*\\.\\./',
              message:
                'Built-in components use only the public tessera-learn API and src/shared/.',
            },
          ],
        },
      ],
    },
  },

  // The plugin/CLI is build-time Node tooling; stdout is its output channel.
  {
    files: ['packages/tessera-learn/src/plugin/**/*.ts'],
    rules: {
      'no-console': 'off',
    },
  },

  // Tests and e2e specs mock SCORM/cmi5/xAPI globals, where `any` and empty
  // blocks are idiomatic, not the published surface.
  {
    files: ['**/tests/**', '**/*.test.ts', '**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-empty': 'off',
      'preserve-caught-error': 'off',
    },
  },

  prettier,
);
