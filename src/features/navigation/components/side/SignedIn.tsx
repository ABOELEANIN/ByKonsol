'use client'
import Link from '@/shared/lib/nav'
import { useT } from '@/infra/i18n/client'
import { ActAsButton, UpgradeButton } from '@/features/access'
import LanguageSwitch from '@/shared/ui/LanguageSwitch'
import { AppIcon } from '@/shared/ui/PageIcon'
import ThemeToggle from '@/shared/ui/ThemeToggle'
import type { SideMenu } from '../../hooks/useSideMenu'
import { SocialLinks } from '../SidebarParts'
import { ROLE_COLOR, ROLE_LABEL, type Role } from '../sidebarNav'
import { BlockHead, useSideBlock } from './SideBlock'

type Me = { full_name: string; organization_name: string }

function ProfileLink() {
  const t = useT()
  return (
    <Link href="/profile" title="My profile" aria-label={t('MY PROFILE')} className="byk-foot-profile">
      <AppIcon name="my-profile" size={24} />
    </Link>
  )
}

/** Who is signed in, and, when the block is open, what they can do about it. */
function Full({ me, role, m }: { me: Me; role: Role; m: SideMenu }) {
  const block = useSideBlock(m, 'person')
  const name = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <BlockHead {...block}>
        <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {me.full_name}
        </span>
      </BlockHead>
      {block.isOpen && <ProfileLink />}
    </div>
  )
  if (!block.isOpen) return name
  return (
    <>
      {name}
      <div
        dir="auto"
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

/** The role and the buttons: one row of icons (.byk-foot in globals.css). */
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
        <form action="/auth/signout" method="post" style={{ marginInlineStart: 'auto' }}>
          <button
            type="submit"
            title="Sign out"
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
export function SignedIn({ me, role, m }: { me: Me; role: Role; m: SideMenu }) {
  const { open } = m
  return (
    <div
      style={{
        flexShrink: 0,
        background: 'var(--byk-surface)',
        padding: open ? '8px 16px' : '12px 0',
        borderTop: '1px solid var(--byk-border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: open ? 'stretch' : 'center',
        gap: open ? 0 : 10,
      }}
    >
      {open ? <Full me={me} role={role} m={m} /> : <Slim me={me} role={role} />}
    </div>
  )
}
