// Code checks (ESLint). Run: npm run lint
import { FlatCompat } from '@eslint/eslintrc'

const compat = new FlatCompat({ baseDirectory: import.meta.dirname })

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
]

export default config
