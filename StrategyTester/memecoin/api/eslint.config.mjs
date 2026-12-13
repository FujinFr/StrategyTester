// KEEP IN SYNC with backend/eslint.config.mjs: the two apps share one lint policy (same stack, same rules, same
// documented exceptions) and a change to a common rule goes in both. Only the app-specific blocks differ.
// Same stack as frontend/eslint.config.js (eslint 10, typescript-eslint 8, flat config), type-aware:
// the rules that need the type checker (no-floating-promises, no-misused-promises…) read tsconfig.json,
// which includes src/ and test/. No formatting rule: no prettier in this repo.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['dist', 'coverage']),
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      // (disallowTypeAnnotations off: test/utils/test-app.ts types lazy require()s with `typeof import(...)`.)
      // Nest injects by the constructor parameter types (emitDecoratorMetadata): the rule only flags
      // the imports that are really type-only, and leaves the ones a decorated class needs as values.
      '@typescript-eslint/consistent-type-imports': ['error', { disallowTypeAnnotations: false }],
    },
  },
  {
    // supertest / jest.fn() / JSON.parse hand back `any` by design: the no-unsafe-* family would force a cast
    // on every `res.body.x` of every test (~100 errors) for no safety gain. src/ keeps all of them.
    // Test stubs are `async () => value` on purpose: they stand in for a function returning a Promise.
    files: ['test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    // The domain modules are skeletons (docs/specs: every method throws 'TODO'): their signatures are the
    // contract, so unused parameters and `async` without `await` are expected until each one is written.
    // Drop this block once the modules are implemented.
    files: ['src/modules/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { args: 'none' }],
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    // Project convention: Mongoose entities extend Document<any> (the _id type is not worth a generic here).
    files: ['src/modules/*/entities/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
]);
