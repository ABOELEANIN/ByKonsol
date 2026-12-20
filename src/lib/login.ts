/** Usernames are mapped to an internal sign-in address, so people can log in with "Karim.Ahmed". */
export const LOGIN_DOMAIN = 'portal.bykonsol.com'
export function usernameToEmail(username: string) {
  return `${username.trim().toLowerCase()}@${LOGIN_DOMAIN}`
}
/** Accepts either a username or a full email address. */
export function loginToEmail(input: string) {
  const v = input.trim()
  return v.includes('@') ? v : usernameToEmail(v)
}
