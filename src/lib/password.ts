/** Rule for temporary passwords an admin types for someone else (2026-12-21): no more shared, guessable starters. */
export const TEMP_PASSWORD_RULE = 'The temporary password needs at least 10 characters, with both letters and numbers'

const COMMON = ['123456', 'password', 'qwerty', 'bykonsol', 'welcome', 'admin']

export function tempPasswordProblem(password: string): string | null {
  const p = String(password || '')
  if (p.length < 10 || !/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return TEMP_PASSWORD_RULE
  if (COMMON.some(w => p.toLowerCase().includes(w))) return TEMP_PASSWORD_RULE
  return null
}
