// The addresses the app had before 26 December 2026 (docs/adr/0027). bykonsol.app and www.bykonsol.app belong to the company
// ByKONSOL and stay apart from MyLogistics: only pages that the app really had there lead to the new address, one by one.
// Everything else on them is not the app. Server routes and files stay, because outside services still call them.
import { NextResponse, type NextRequest } from 'next/server'
import { SITE } from './site'

const COMPANY = new Set(['bykonsol.app', 'www.bykonsol.app'])
const OLD_APP = 'bykonsol.vercel.app'

/** First part of the address of every page the app has or had. A new page is not added: nobody has an old link to it. */
export const APP_PAGES = new Set([
  ...['login', 'signup', 'forgot', 'reset', 'onboarding', 'mfa', 'start', 'account', 'home', 'inbox', 'dashboard'],
  ...['act-as', 'admin', 'approvals', 'assignments', 'container-tracking', 'contracts', 'customs', 'departments'],
  ...['director', 'document-settings', 'documentation', 'email-setup', 'external-organization-data'],
  ...[
    'external-organizations',
    'lm-ld',
    'my-map',
    'orders',
    'organisation',
    'platform',
    'portal',
    'profile',
    'reports',
  ],
  ...['security', 'settings', 'shipments', 'templates', 'tenants', 'truck-route', 'wecom', 'wecom-setup', 'whatsapp'],
  // their names before
  ...['whatsapp-setup', 'stakeholders', 'partner-data'],
])
/** What never travels in an address to another host: codes and keys, and places to go to afterwards */
const STAYS =
  /^(code|state|token.*|.*_token|key|api_?key|secret|password|signature|next|redirect.*|return.*|callback.*|url)$/i

/** The files of the app that an open tab or an outside service may still ask for */
const FILE = /^\/[\w./-]+\.(js|css|map|json|webmanifest|png|jpe?g|svg|webp|ico|woff2?|txt|xml|pdf|glb|mp4)$/i

type Answer = { to: string } | 'NOT_HERE' | null
const whose = (host: string | null) => {
  const name = (host ?? '').toLowerCase().replace(/:\d+$/, '')
  return COMPANY.has(name) ? 'COMPANY' : name === OLD_APP ? 'APP' : null
}
const isServed = (path: string) => /^\/(api|_next)(\/|$)/.test(path) || FILE.test(path)

function atNewAddress(path: string, search: string) {
  const to = new URL(SITE)
  to.pathname = path
  for (const [k, v] of new URLSearchParams(search)) if (!STAYS.test(k)) to.searchParams.append(k, v)
  return { to: to.href }
}

/** Where a page of an old address leads; NOT_HERE when the company address has no such page; null when it is served as it is */
export function oldAddress(host: string | null, path: string, search = ''): Answer {
  const old = whose(host)
  if (!old || isServed(path)) return null
  if (APP_PAGES.has(path.split('/')[1])) return atNewAddress(path, search)
  if (path === '/') return old === 'APP' ? atNewAddress(path, search) : null
  return old === 'COMPANY' ? 'NOT_HERE' : null
}

/** The answer of the server to somebody who comes in at an old address; nothing when the app itself answers */
export function fromOldAddress(request: NextRequest): NextResponse | null {
  const old = oldAddress(request.headers.get('host'), request.nextUrl.pathname, request.nextUrl.search)
  if (old === 'NOT_HERE') return new NextResponse('Not found', { status: 404 })
  // not permanent, because browsers never forget a permanent one
  return old && NextResponse.redirect(old.to, 307)
}
