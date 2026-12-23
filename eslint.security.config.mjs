// Security code checks (ISO/IEC 5055 security weaknesses), run by .github/workflows/security.yml:
//   npx eslint -c eslint.security.config.mjs -f json -o reports/eslint-security.json src
// Kept apart from eslint.config.mjs so findings are measured and reported, not mixed with style checks.
// Each rule's CWE id is in scripts/cwe-5055.json.
import tseslint from '@typescript-eslint/parser'
import security from 'eslint-plugin-security'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import local from './scripts/eslint-local.mjs'

const config = [
  { ignores: ['**/*.d.ts', 'src/infra/supabase/database.types.ts'] },
  {
    files: ['src/**/*.{ts,tsx,js,mjs}'],
    languageOptions: { parser: tseslint, parserOptions: { ecmaFeatures: { jsx: true } } },
    // react-hooks and local are registered only so existing eslint-disable comments resolve.
    plugins: { security, react, 'react-hooks': reactHooks, local },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'security/detect-eval-with-expression': 'error',
      'security/detect-child-process': 'error',
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-non-literal-regexp': 'warn',
      'security/detect-unsafe-regex': 'warn',
      'security/detect-possible-timing-attacks': 'warn',
      'security/detect-pseudoRandomBytes': 'error',
      'security/detect-buffer-noassert': 'error',
      'security/detect-new-buffer': 'error',
      'security/detect-bidi-characters': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'react/no-danger': 'warn',
    },
  },
]

export default config
