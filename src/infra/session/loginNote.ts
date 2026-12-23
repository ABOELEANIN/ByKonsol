// The message that the sign-in page shows once, for example why a session ended. It travels in a cookie of this site and not in
// the address, so that nobody can send a link that makes the sign-in page say something of their own.
const NAME = 'byk_login_note'
const SECONDS = 120

/** For an answer of the server that sends the person to the sign-in page. */
export const loginNoteCookie = (message: string, secure: boolean) =>
  ({ name: NAME, value: message, path: '/login', maxAge: SECONDS, sameSite: 'lax', secure }) as const

/** In the browser: leave a message, then open the sign-in page. */
export function leaveLoginNote(message: string) {
  document.cookie = `${NAME}=${encodeURIComponent(message)}; path=/login; max-age=${SECONDS}; samesite=lax`
}

/** The message in the cookies of a page, or nothing. */
export function readLoginNote(cookies: string): string {
  const value = cookies.split('; ').find(c => c.startsWith(`${NAME}=`))
  if (!value) return ''
  try {
    return decodeURIComponent(value.slice(NAME.length + 1))
  } catch {
    return ''
  }
}

/** On the sign-in page: the message, which is then gone. */
export function takeLoginNote(): string {
  const note = readLoginNote(document.cookie)
  if (note) document.cookie = `${NAME}=; path=/login; max-age=0; samesite=lax`
  return note
}
