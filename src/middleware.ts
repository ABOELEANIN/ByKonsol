import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { missingPart, pageOf } from '@/features/navigation/address'
import { ADDRESS } from '@/infra/http/address'
import { fromOldAddress } from '@/infra/http/oldAddress'
import { WANTED, wantedCookie, wantedPage } from '@/infra/session/wantedPage'
import { DEMO_OFF, demoMayNot, isDemoVisitor } from '@/infra/session/demo'

/** Pages a signed-out visitor may open, besides /login */
const PUBLIC_PAGES = new Set(['/', '/auth/callback', '/signup', '/forgot', '/reset'])

/** A call to a server route goes straight on, unless it is one that a demo visitor may not make and somebody is signed in. */
const goesOn = (request: NextRequest, path: string) =>
  path.startsWith('/api/') &&
  (!demoMayNot(request.method, path) || !request.cookies.getAll().some(c => c.name.startsWith('sb-')))

/** What the app or the browser fetches by itself (parts of a page, scripts, pictures), not a page that somebody opens */
const byItself = (headers: Headers) =>
  headers.has('rsc') || (headers.get('sec-fetch-dest') ?? 'document') !== 'document'

/** An address that opens one part of a page names the part: /mylogistics/import-logistics/foreign-inbound?module=FIN */
function toPart(request: NextRequest) {
  const url = request.nextUrl.clone()
  const part = missingPart(url.pathname + url.search)
  if (!part) return null
  for (const [name, value] of new URLSearchParams(part)) url.searchParams.set(name, value)
  return NextResponse.redirect(url)
}

/** Opens the page of an address. The address is the place of the page in the menu, and the page is where its folder is (docs/adr/0120). */
function opener(request: NextRequest, headers: Headers) {
  const path = request.nextUrl.pathname
  // only the address of a whole page is looked up in the menu (app/(dashboard)/layout.tsx)
  headers.delete(ADDRESS)
  if (!byItself(request.headers)) headers.set(ADDRESS, path)
  const url = request.nextUrl.clone()
  url.pathname = pageOf(path)
  const init = { request: { headers } }
  return () => (url.pathname === path ? NextResponse.next(init) : NextResponse.rewrite(url, init))
}

/** To the sign-in page; the page that the visitor wanted waits until then. What is fetched by itself does not count. */
function toSignIn(request: NextRequest, csp: string) {
  const url = request.nextUrl.clone()
  const wanted = byItself(request.headers) ? null : wantedCookie(url.pathname + url.search, url.protocol === 'https:')
  url.pathname = '/login'
  const redirect = NextResponse.redirect(url)
  redirect.headers.set('content-security-policy', csp)
  if (wanted) redirect.cookies.set(wanted)
  return redirect
}

/** Every way of signing in ends at /start: from there to the page that was wanted before, with a sign-in that was renewed here */
function toWanted(request: NextRequest, path: string, answer: NextResponse) {
  const wanted = path === '/start' ? wantedPage(request.cookies.get(WANTED)?.value) : ''
  if (!wanted) return answer
  const redirect = NextResponse.redirect(new URL(wanted, request.nextUrl.origin))
  answer.cookies.getAll().forEach(c => redirect.cookies.set(c))
  return redirect
}

/** The addresses the app had before are looked at first: the one of the company ByKONSOL is not the app */
export const middleware = async (request: NextRequest) => fromOldAddress(request) ?? toPart(request) ?? inApp(request)

async function inApp(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (goesOn(request, path)) return NextResponse.next()

  // Per-request nonce for a strict script-src. 'strict-dynamic' trusts scripts loaded by a
  // nonced script (so Next.js's own chunks load), and ignores 'self'/https:/'unsafe-inline' in
  // modern browsers while keeping them as a fallback for older ones. Any injected (XSS) inline
  // script without this nonce is blocked. Only script-src is set here; framing, fonts, images,
  // styles and API calls are left to vercel.json so maps, Google Fonts and Supabase keep working.
  const nonce = btoa(crypto.randomUUID())
  const csp = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval' 'unsafe-inline' https:; object-src 'none'; base-uri 'self';`

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  // Next.js reads the nonce from this request header and stamps it onto the scripts it renders.
  requestHeaders.set('content-security-policy', csp)

  const goOn = opener(request, requestHeaders)
  let supabaseResponse = goOn()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = goOn()
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
        },
      },
    },
  )

  // Checks the signature and the end time of the sign-in token here, without a trip to the sign-in service (and renews
  // the token when it is about to end). It only decides where to send the visitor. The database checks the same token
  // for every row, and the app's frame and getMe still ask the sign-in service (src/infra/session/user.ts), so a
  // sign-in that was ended elsewhere stops there.
  let claims = await supabase.auth.getClaims()
  // no answer (a connection that was closed) is not "signed out": asked once more
  if (isAuthRetryableFetchError(claims.error)) claims = await supabase.auth.getClaims()
  const signedIn = claims.data

  if (path.startsWith('/api/'))
    return isDemoVisitor(signedIn?.claims)
      ? NextResponse.json({ ok: false, error: DEMO_OFF }, { status: 403 })
      : supabaseResponse

  const isPublicPage = path.startsWith('/login') || PUBLIC_PAGES.has(path)

  if (!signedIn && !isPublicPage) {
    return toSignIn(request, csp)
  }

  // A signed-in visitor still sees /login: the page offers "Continue as …" or "Sign in as someone else".

  supabaseResponse.headers.set('content-security-policy', csp)
  return toWanted(request, path, supabaseResponse)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|pwa/|flags/|icons/|api).*)', '/api/:path*'],
}
