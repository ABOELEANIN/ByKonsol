/** Usernames are mapped to an internal sign-in address, so people can log in with "Karim.Ahmed". A username that is an e-mail
 *  address is the sign-in address itself. */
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
