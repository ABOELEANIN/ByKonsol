// The page that a signed-out visitor wanted to open: a bookmark, a link in a message, an invitation. It waits in a cookie of this
// site while the person signs in, also with a code or with Google, and is opened then instead of the start page.
export const WANTED = 'byk_wanted'
const SECONDS = 600
/** Steps of the sign-in itself, never a page somebody wanted */
const STEPS = /^\/(login|start|mfa|onboarding|account\/password|auth)(\/|\?|$)/
/** Files that the browser fetches by itself, such as the map storage script /map-sw.js, are not pages either */
const FILES = /^[^?]*\.(js|mjs|css|map|json|webmanifest|txt|xml|ico|png|jpe?g|webp|svg|glb|bin|woff2?)(\?|$)/i

/** Only a page of this site: the browser reads "//other.site" and "/\other.site" as another address. */
const safe = (page: string) =>
  /^\/[A-Za-z0-9]/.test(page) && page.length <= 500 && !/[\\\s]/.test(page) && !STEPS.test(page) && !FILES.test(page)
    ? page
    : ''

/** The page that the cookie names, as the server reads it, or nothing. */
export const wantedPage = (value: string | undefined) => safe(value ?? '')

/** For the answer that sends a signed-out visitor to the sign-in page, or null when there is nothing to keep. */
export function wantedCookie(page: string, secure: boolean) {
  const value = safe(page)
  return value ? ({ name: WANTED, value, path: '/', maxAge: SECONDS, sameSite: 'lax', secure } as const) : null
}

/** In the browser, after the sign-in: the page, which is then forgotten. */
export function takeWantedPage(): string {
  const value = document.cookie.split('; ').find(c => c.startsWith(`${WANTED}=`))
  if (!value) return ''
  document.cookie = `${WANTED}=; path=/; max-age=0; samesite=lax`
  try {
    return safe(decodeURIComponent(value.slice(WANTED.length + 1)))
  } catch {
    return ''
  }
}
