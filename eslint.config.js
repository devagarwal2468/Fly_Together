import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/.data/**',
      '.claude/**',
      '**/drizzle/**',
      'playwright-report/**',
      'test-results/**',
      'apps/web/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
  {
    // k6 scripts run inside k6's JavaScript runtime, not Node.
    files: ['tests/performance/**/*.js'],
    languageOptions: { globals: { __ENV: 'readonly', __VU: 'readonly', __ITER: 'readonly' } },
    rules: { 'no-console': 'off' },
  },
  {
    // Operator CLI scripts and the container launcher print to the terminal by design.
    files: ['scripts/**/*.mjs', 'scripts/**/*.ts', 'deploy/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
);
