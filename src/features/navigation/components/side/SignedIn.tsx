'use client'
import Link from 'next/link'
import { useT } from '@/infra/i18n/client'
import { ActAsButton, UpgradeButton } from '@/features/access'
import LanguageSwitch from '@/shared/ui/LanguageSwitch'
import { AppIcon } from '@/shared/ui/PageIcon'
import ThemeToggle from '@/shared/ui/ThemeToggle'
import { SocialLinks } from '../SidebarParts'
import { ROLE_COLOR, ROLE_LABEL, type Role } from '../sidebarNav'

type Me = { full_name: string; organization_name: string }

function ProfileLink() {
  const t = useT()
  return (
    <Link
      href="/profile"
      title="My profile"
      style={{
        flexShrink: 0,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        border: '1px solid #38BDF8',
        borderRadius: 6,
        padding: '2px 7px',
        color: '#38BDF8',
        fontFamily: "'Poppins',sans-serif",
        fontSize: 10.5,
        fontWeight: 600,
        letterSpacing: '0.03em',
        textDecoration: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
      </svg>
      {t('MY PROFILE')}
    </Link>
  )
}

/** Who is signed in, and what they can do about it. */
function Full({ me, role }: { me: Me; role: Role }) {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 600,
            fontSize: 13,
            color: 'var(--byk-text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {me.full_name}
        </div>
        <ProfileLink />
      </div>
      <div
        style={{
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim2)',
          marginTop: 2,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {me.organization_name}
      </div>
      <FootButtons role={role} />
    </>
  )
}

/** The role and the buttons: with words on a wide screen, one row of icons on a phone (.byk-foot in globals.css). */
function FootButtons({ role }: { role: Role }) {
  const t = useT()
  return (
    <div className="byk-foot">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 8,
          gap: 6,
        }}
      >
        <span
          className="byk-foot-role"
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 11,
            color: ROLE_COLOR[role],
            border: `1px solid ${ROLE_COLOR[role]}44`,
            borderRadius: 3,
            padding: '2px 6px',
            letterSpacing: '0.03em',
            whiteSpace: 'nowrap',
          }}
        >
          {t(ROLE_LABEL[role])}
        </span>
        <SocialLinks />
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
        <ThemeToggle />
        <span className="byk-foot-lang">
          <span className="byk-foot-icon">
            <AppIcon name="globe" size={20} />
          </span>
          <LanguageSwitch compact />
        </span>
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginTop: 10,
          paddingTop: 10,
          borderTop: '1px solid var(--byk-border)',
        }}
      >
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <ActAsButton />
          <UpgradeButton />
        </span>
        <form action="/auth/signout" method="post" style={{ marginLeft: 'auto' }}>
          <button
            type="submit"
            aria-label={t('SIGN OUT')}
            style={{
              background: 'transparent',
              border: '1px solid var(--byk-dim2)',
              borderRadius: 6,
              padding: '4px 10px',
              whiteSpace: 'nowrap',
              color: 'var(--byk-dim2)',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              cursor: 'pointer',
              letterSpacing: '0.03em',
            }}
          >
            <span className="byk-foot-icon">
              <AppIcon name="sign-out" size={20} />
            </span>
            <span className="byk-foot-text">{t('SIGN OUT')}</span>
          </button>
        </form>
      </div>
    </div>
  )
}

function Slim({ me, role }: { me: Me; role: Role }) {
  return (
    <>
      <Link href="/profile" title="My profile" style={{ textDecoration: 'none' }}>
        <div
          title={`${me.full_name} · ${ROLE_LABEL[role]}`}
          style={{
            width: 28,
            height: 28,
            borderRadius: '50%',
            border: `1px solid ${ROLE_COLOR[role]}`,
            color: ROLE_COLOR[role],
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          {me.full_name
            .split(' ')
            .map(w => w[0])
            .slice(0, 2)
            .join('')
            .toUpperCase()}
        </div>
      </Link>
      <form
        action="/auth/signout"
        method="post"
        style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}
      >
        <ActAsButton compact />
        <UpgradeButton compact />
        <button
          type="submit"
          title="Sign out"
          style={{
            background: 'transparent',
            border: '1px solid var(--byk-dim2)',
            borderRadius: 6,
            padding: '2px 6px',
            color: 'var(--byk-dim2)',
            fontSize: 14,
            cursor: 'pointer',
          }}
        >
          <AppIcon name="sign-out" size={22} style={{ display: 'block' }} />
        </button>
      </form>
    </>
  )
}

/** The foot of the menu. */
export function SignedIn({ me, role, open }: { me: Me; role: Role; open: boolean }) {
  return (
    <div
      style={{
        flexShrink: 0,
        background: 'var(--byk-surface)',
        padding: open ? '12px 16px' : '12px 0',
        borderTop: '1px solid var(--byk-border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: open ? 'stretch' : 'center',
        gap: open ? 0 : 10,
      }}
    >
      {open ? <Full me={me} role={role} /> : <Slim me={me} role={role} />}
    </div>
  )
}
