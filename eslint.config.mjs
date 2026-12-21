// Code checks (ESLint). Run: npm run lint
import { readdirSync } from 'node:fs'
import { FlatCompat } from '@eslint/eslintrc'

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
    ignores: [
      'src/features/*/data/**',
      'src/shared/data/**',
      'src/infra/**',
      // Sign-in and access screens: moved in the next step, after the sign-up change lands.
      'src/app/(auth)/login/page.tsx',
      'src/app/(dashboard)/security/page.tsx',
      'src/app/account/password/page.tsx',
      'src/app/auth/callback/route.ts',
      'src/app/api/account/**',
      'src/app/api/admin/signups/**',
      'src/app/page.tsx',
      'src/components/landing/LanguageGate.tsx',
      'src/components/login/loginContent.ts',
      'src/components/portal/**',
    ],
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

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'public/**', 'next-env.d.ts'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      // Most database rows are still untyped; replace `any` step by step with types from
      // src/infra/supabase/database.types.ts instead of failing every check.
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
]

export default config
