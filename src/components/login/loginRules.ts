// What the sign-in page says and accepts.
export const PROVIDERS = { google: 'Google', linkedin_oidc: 'LinkedIn' } as const
export type Provider = keyof typeof PROVIDERS

export const SSO_EMAIL = 'Enter your work email, for example you@company.com'

/** The sign-in name of a person: usernames are kept as addresses of the portal. */
export const shownLogin = (mail: string) => (mail.endsWith('@portal.bykonsol.com') ? mail.split('@')[0] : mail)

/** The domain of a work email, or nothing when it is not one. */
export function ssoDomain(email: string): string {
  const domain = email.trim().toLowerCase().split('@')[1] || ''
  return domain.includes('.') ? domain : ''
}

/** Why the page of the organization did not open. No message means that no page was found. */
export function ssoProblem(domain: string, message = ''): string {
  if (!message || /no sso provider|not found|identity provider/i.test(message))
    return `Organization sign-in is not set up for ${domain}. Use your username and password, or ask the Portal Super Admin to connect your organization.`
  return /disabled|not enabled/i.test(message) ? 'Organization sign-in is not switched on yet.' : message
}

export const socialProblem = (name: string, message: string) =>
  /not enabled/i.test(message) ? `${name} sign-in is not switched on yet.` : message
