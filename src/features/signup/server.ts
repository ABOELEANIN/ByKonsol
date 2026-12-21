// Server side only (API routes and server pages): service-role calls, mailer and checks.
export * from './data/admin.server'
export * from './lib/guard.server'
export * from './lib/mailer.server'
export * from './lib/mailTexts'
export { isEmail, isPortalAddress } from './lib/rules'
export { signupDecide, signupSubmit } from './data/signup'
