// Code checks (ESLint). Run: npm run lint
import { readdirSync } from 'node:fs'
import { FlatCompat } from '@eslint/eslintrc'
import local from './scripts/eslint-local.mjs'

const compat = new FlatCompat({ baseDirectory: import.meta.dirname })

// Layer rule (docs/ARCHITECTURE.md, ADR 0002):
// 1. src/shared and src/infra never import business code (features, app, components, lib).
// 2. A feature's public entry points are the files at its root (index.ts, settings.ts ...);
//    its subfolders (components/, data/, lib/, hooks/) are private to it.
// 3. Other code imports a feature only through those root files.
const FEATURES = readdirSync(new URL('./src/features', import.meta.url), { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
const featureInternals = except => ({
  regex: `^@/features/(?!${except ? `${except}/` : '$^'})[^/]+/[^/]+/.+`,
  message: 'Import another business area only through its root files: @/features/<area> or @/features/<area>/<entry>.',
})
const layerRules = [
  {
    files: ['src/shared/**', 'src/infra/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@/(features|app|components|lib)(/|$)',
              message: 'src/shared and src/infra must not depend on business code (see docs/ARCHITECTURE.md).',
            },
          ],
        },
      ],
    },
  },
  {
    // tests/unit may import a feature's internals: a unit test checks one file on its own.
    files: ['src/app/**', 'src/components/**', 'src/lib/**', 'tests/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [featureInternals(null)] }] },
  },
  ...FEATURES.map(area => ({
    files: [`src/features/${area}/**`],
    rules: { 'no-restricted-imports': ['error', { patterns: [featureInternals(area)] }] },
  })),
  {
    // Data access (ADR 0006): only data/ folders talk to the database or storage: a feature's own data/,
    // src/shared/data (shared pickers, table layouts) or src/infra (clients, session).
    files: ['src/**'],
    ignores: ['src/features/*/data/**', 'src/shared/data/**', 'src/infra/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...[
          ["CallExpression[callee.property.name='rpc']", '.rpc()'],
          ["CallExpression[callee.property.name='from']:not([callee.object.name=/^[A-Z]/])", '.from()'],
          [
            "MemberExpression[property.name='storage'][object.type!='ThisExpression'][object.name!='navigator']",
            '.storage',
          ],
        ].map(([selector, what]) => ({
          selector,
          message: `Use ${what} only in this feature's data/ folder and import the function from there (docs/adr/0006-data-access.md).`,
        })),
      ],
    },
  },
]

// Folders already free of `any`: keep them that way (docs/adr/0010-no-any.md). Add a folder once it reaches zero.
const TYPED = ['src/**']
// Still loose (docs/adr/0010-no-any.md): generated DB types and row aliases that need one row type per database function.
const TYPED_EXCEPT = ['src/infra/supabase/database.types.ts']

const config = [
  // supabase/functions runs on Deno, with its own names and imports
  { ignores: ['.next/**', 'node_modules/**', 'public/**', 'next-env.d.ts', 'supabase/functions/**'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Most database rows are still untyped; `any` is removed area by area (docs/adr/0010-no-any.md):
      // folders in TYPED fail on it, scripts/any-count.mjs stops it growing everywhere else.
      '@typescript-eslint/no-explicit-any': 'off',
      // Apostrophes and quotes in text are fine in React; escaping them only hurts readability.
      'react/no-unescaped-entities': 'off',
      // Every <img> shows an uploaded logo, a data: URL or a QR code, which next/image cannot optimise.
      '@next/next/no-img-element': 'off',
      // The root layout loads the Arabic / Chinese font only for that language (App Router, not pages/).
      '@next/next/no-page-custom-font': 'off',
      // Names that start with _ are kept on purpose (unused function arguments).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // Server code: "useTool" in the flow AI agent is a plain function, not a React hook.
    files: ['src/app/api/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  ...layerRules,
  // no circular import: which file loads first would decide what works
  { files: ['src/**'], rules: { 'import/no-cycle': ['error', { ignoreExternal: true }] } },
  { plugins: { local }, rules: { 'local/off-needs-reason': 'error' } },
  { files: ['src/**'], rules: { 'local/no-double-assertion': 'error' } },
  // What can be clicked can also be pressed with the keyboard (WCAG 2.1.1): a <button>, or press and pressRow.
  { files: ['src/**/*.tsx'], rules: { 'jsx-a11y/click-events-have-key-events': 'error', 'local/row-keys': 'error' } },
  // Arabic is read from right to left (ADR 0018)
  { files: ['src/**/*.{ts,tsx}'], rules: { 'local/start-and-end': 'error' } },
  { files: ['src/features/*/{components,hooks}/**', 'src/app/**/*.tsx'], rules: { 'local/answer-read': 'error' } },
  // Dates in the time zone of the person (ADR 0081)
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/shared/lib/when.ts', 'src/shared/lib/sortValue.ts'],
    rules: { 'local/own-zone': 'error' },
  },
  // The address of a page is its place in the side menu (ADR 0120)
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/shared/lib/nav.tsx',
      'src/infra/http/open.ts',
      'src/features/navigation/components/MenuAddresses.tsx',
    ],
    rules: { 'local/own-address': 'error' },
  },
  { files: ['src/app/**/route.ts'], rules: { 'local/checked-input': 'error', 'local/one-refusal': 'error' } },
  { files: TYPED, ignores: TYPED_EXCEPT, rules: { '@typescript-eslint/no-explicit-any': 'error' } },
]

export default config
