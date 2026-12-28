/** A username is an e-mail address and the sign-in address itself. A plain name, as given before 28 Dec 2026, is mapped to an
 *  internal address, so that its owner can still sign in. */
const LOGIN_DOMAIN = 'portal.bykonsol.com'
export function usernameToEmail(username: string) {
  const name = username.trim().toLowerCase()
  return name.includes('@') ? name : `${name}@${LOGIN_DOMAIN}`
}
/** Accepts either a username or a full email address. */
export function loginToEmail(input: string) {
  const v = input.trim()
  return v.includes('@') ? v : usernameToEmail(v)
}
