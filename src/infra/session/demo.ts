// TRY A DEMO on the sign-in page. The mark "demo" stands in the sign-in token and only the server can write it. The database
// refuses what such a visitor may not do (core.trg_demo_off) and keeps the rest for RESET DEMO; here are the rules for the server routes.

type Token = { app_metadata?: object; amr?: unknown }

/** An account that is offered as a demo, also for the person who has its password. */
export const isDemoAccount = (who: { app_metadata?: object } | null | undefined) =>
  (who?.app_metadata as { demo?: unknown } | undefined)?.demo === true

/** Came in with TRY A DEMO, not with the password: edits the demo until somebody resets it. */
export const isDemoVisitor = (token: Token | null | undefined) =>
  isDemoAccount(token) &&
  !(Array.isArray(token?.amr) && token.amr.some((a: { method?: unknown } | null) => a?.method === 'password'))

/** One demo account has many visitors: signing out ends only this visit. */
export const signOutScope = (who: Parameters<typeof isDemoAccount>[0]) => (isDemoAccount(who) ? 'local' : 'global')

export const DEMO_OFF = 'This is switched off in the demo.'

/** Server routes that a demo visitor may call although they are not a plain question. */
const OPEN = new Set([
  '/api/demo',
  '/api/assistant',
  '/api/route/truck',
  '/api/speed',
  '/api/account/forgot',
  '/api/account/signup',
])

/** Server routes send messages, ask the paid AI and write with the rights of the server: whether this call needs to know who asks. */
export const demoMayNot = (method: string, path: string) =>
  path.startsWith('/api/email/oauth/') || (!/^(GET|HEAD|OPTIONS)$/.test(method) && !OPEN.has(path))
