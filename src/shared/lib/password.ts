/** Rule for temporary passwords an admin types for someone else (2026-12-21): no more shared, guessable starters. */
export const TEMP_PASSWORD_RULE = 'The temporary password needs at least 10 characters, with both letters and numbers'

const COMMON = ['123456', 'password', 'qwerty', 'bykonsol', 'mylogistics', 'welcome', 'admin']

export function tempPasswordProblem(password: string): string | null {
  const p = String(password || '')
  if (p.length < 10 || !/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return TEMP_PASSWORD_RULE
  if (COMMON.some(w => p.toLowerCase().includes(w))) return TEMP_PASSWORD_RULE
  return null
}

export const LEAKED_PASSWORD = 'This password was found in a data leak. Choose another one'

/** Why the sign-in service did not take a new password, in words that every language has. */
export const passwordRefusal = (message: string) =>
  /different from the old/i.test(message)
    ? 'Choose a password you have not used before'
    : /weak|characters/i.test(message)
      ? 'Use at least 8 characters, with letters and numbers'
      : 'Something went wrong. Please try again'

/**
 * Is this password in the public list of leaked passwords (Have I Been Pwned)? The password never leaves the app: only the
 * first 5 of the 40 characters of its SHA-1 fingerprint are sent, and the answer holds hundreds of fingerprints to compare
 * with here. When the list cannot be reached in 3 seconds the password is accepted, so nobody is locked out.
 */
export async function leakedPassword(password: string): Promise<boolean> {
  try {
    const bytes = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(password))
    const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      headers: { 'Add-Padding': 'true' },
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return false
    // padding lines have the count 0
    return (await res.text()).split(/\r?\n/).some(l => l.startsWith(hash.slice(5) + ':') && !l.endsWith(':0'))
  } catch {
    return false
  }
}
