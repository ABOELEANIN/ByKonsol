// The way to a page for the server and for a full page load. The address of a page is its place in the side menu, which only
// /open looks up (src/app/open/route.ts); the code goes on naming the page by its folder (docs/adr/0117).
import { redirect as nextRedirect } from 'next/navigation'

/** The steps of signing in have no place in the menu */
const ALONE = /^\/(login|start|mfa|onboarding|account|auth|open|api)?([/?#]|$)/

export const through = (page: string) => (ALONE.test(page) ? page : `/open?to=${encodeURIComponent(page)}`)

/** Sends the visitor to another page of the app */
export function redirect(page: string): never {
  nextRedirect(through(page))
}
