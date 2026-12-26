import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import ember from 'eslint-plugin-ember/recommended'
import prettier from 'eslint-config-prettier'
import globals from 'globals'
import harnessed from '@harnessed-ts/eslint-plugin'

// The Ember app and the guide. The other code is plain TypeScript.
const emberFiles = ['app/**', 'docs-app/**']

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-jig/**',
      // The package of electron-builder (ADR-0007).
      'desktop/out/**',
      '**/dist-demo/**',
      'dist-site/**',
      '**/*.d.ts',
      // The report pages that skillsaw wrote (packages/host/src/report-fixtures.ts).
      'packages/host/src/report-pages.ts',
      'docs/**',
      '.skillsaw/**',
      '**/*.cjs',
      'app/config/**',
      'app/tmp/**',
      'docs-app/config/**',
      '**/dist-tests/**',
      // The copy of the Ember Workbench footer kit and the footer that it writes.
      'scripts/workbench-footer/**',
      'docs-app/app/components/workbench-footer.gts',
      'docs-app/app/components/workbench-header.gts',
      'app/app/components/workbench-footer.gts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // The Ember app: `.gts` needs the Ember parser. These rules do not use type information.
  ...[ember.configs.base, ember.configs.gts].map(config => ({ ...config, files: emberFiles })),
  {
    files: ['{app,docs-app}/**/*.{ts,gts}'],
    languageOptions: {
      parser: ember.parser,
      parserOptions: { projectService: false, project: null },
      globals: globals.browser,
    },
  },
  {
    // The render and acceptance tests and the stories read the page only through harnesses, and
    // check with `should` (rebuild FR-6). The unit tests and the story test runner can use QUnit.
    files: [
      'app/tests/acceptance/**/*.{ts,gts}',
      'app/tests/integration/**/*.{ts,gts}',
      'app/app/stories/**/*.{ts,gts}',
      'docs-app/tests/acceptance/**/*.{ts,gts}',
    ],
    plugins: { harnessed },
    rules: {
      'harnessed/await-should': 'error',
      'harnessed/no-raw-locator-in-test': ['error', { testDirs: ['tests', 'stories'] }],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.object.name='assert']",
          message: 'Check with a harness and `should`, not with `assert`.',
        },
        {
          selector: 'MemberExpression[property.name=/^querySelector(All)?$/]',
          message: 'Read the page with a harness. If the harness cannot read it, add a method.',
        },
      ],
    },
  },
  {
    // The stories are not code of the app: `staticAppPaths` keeps them out of its modules, and
    // only the Jig page and the story tests load them. Their play functions use the harnesses.
    files: ['app/app/stories/**/*.{ts,gts}'],
    rules: { 'ember/no-test-support-import': 'off' },
  },
  {
    // The scripts and the config files are plain Node modules.
    files: ['**/*.mjs', 'eslint.config.js'],
    languageOptions: {
      parserOptions: { projectService: false, project: null },
      globals: globals.node,
    },
  },
  prettier,
)
