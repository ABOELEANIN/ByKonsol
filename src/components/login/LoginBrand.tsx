import { CardLogo } from '@/shared/ui/BrandLogo'
import { DEFAULT_LOGIN, type LoginContent } from './loginContent'

/** The top of the sign-in card: the MyLogistics logo, or the logo and words set in the website editor */
export function LoginBrand({ c }: { c: LoginContent }) {
  const own = c.logo || c.brand !== DEFAULT_LOGIN.brand || c.tagline !== DEFAULT_LOGIN.tagline
  return (
    <div style={{ textAlign: 'center', marginBottom: 28 }}>
      {!own && <CardLogo />}
      {c.logo && (
        <img
          src={c.logo}
          alt=""
          style={{ display: 'block', maxWidth: 160, maxHeight: 64, objectFit: 'contain', margin: '0 auto 16px' }}
        />
      )}
      {own && c.brand && (
        <div style={{ fontWeight: 900, fontSize: 22, color: 'var(--byk-text)', letterSpacing: '0.03em' }}>
          {c.brand}
        </div>
      )}
      {own && c.tagline && (
        <div style={{ fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em', marginTop: 4 }}>{c.tagline}</div>
      )}
      {c.note && (
        <div style={{ fontSize: 13, color: 'var(--byk-sub)', marginTop: 12, whiteSpace: 'pre-line' }}>{c.note}</div>
      )}
    </div>
  )
}
