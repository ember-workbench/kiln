import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import ember from 'eslint-plugin-ember/recommended'
import emberTemplates from 'eslint-plugin-ember/configs/template-lint-migration'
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
      'packages/engine/host/config/**',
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
  // The template rules of ember-template-lint, as rules of eslint-plugin-ember.
  ...emberTemplates.map(config => ({
    ...config,
    files: emberFiles.map(glob => `${glob}/*.gts`),
  })),
  {
    // The pages take the keys of all their controls: Mod+Z is the undo of this person, Enter opens
    // a card, and Escape closes the editor. The element with the handler is not a control.
    files: ['app/app/components/issue-stick/index.gts'],
    rules: { 'ember/template-no-invalid-interactive': ['error', { ignoredTags: ['section'] }] },
  },
  {
    files: ['app/app/components/issues/{index,surfaces}.gts'],
    rules: { 'ember/template-no-invalid-interactive': ['error', { ignoredTags: ['div'] }] },
  },
  {
    files: ['app/app/components/issues/inline-edit.gts'],
    rules: { 'ember/template-no-invalid-interactive': ['error', { ignoredTags: ['form'] }] },
  },
  {
    // The drag of the end of a bar starts when the pointer goes down.
    files: ['app/app/components/issue-stick/index.gts'],
    rules: { 'ember/template-no-pointer-down-event-binding': 'off' },
  },
  {
    // `ItemGroup` of Joinery has the role `list`. The rule does not see into the component.
    files: ['app/app/components/interviews/{index,page-parts}.gts'],
    rules: { 'ember/template-require-context-role': 'off' },
  },
  {
    // The livery is a set of colours from the settings, so its style cannot be in a CSS file.
    files: ['app/app/components/livery/style.gts'],
    rules: { 'ember/template-no-forbidden-elements': 'off' },
  },
  {
    // `@id` of a grid column is the name of a field, not an `id` of the page. This page has two
    // grids with the same field.
    files: ['docs-app/app/templates/flag-sources.gts'],
    rules: { 'ember/template-no-duplicate-id': 'off' },
  },
  {
    // A test gives its markup the colours and the size that the audit and the harness measure.
    files: ['app/tests/integration/**/*.gts'],
    rules: { 'ember/template-no-inline-styles': 'off' },
  },
  {
    // Each test of this file has its own small page. The rule counts the landmarks of the whole
    // file. The separator and the page with the keys are copies of the markup of Kiln.
    files: ['app/tests/integration/harnesses-test.gts'],
    rules: {
      'ember/template-no-duplicate-landmark-elements': 'off',
      'ember/template-no-invalid-interactive': ['error', { ignoredTags: ['section'] }],
      'ember/template-no-pointer-down-event-binding': 'off',
    },
  },
  {
    files: ['{app,docs-app}/**/*.{ts,gts}'],
    languageOptions: {
      parser: ember.parser,
      parserOptions: { projectService: false, project: null },
      globals: globals.browser,
    },
  },
  {
    // The test host of the engine: its app, its worker, and the functions of its test on the page.
    files: ['packages/engine/host/**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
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
