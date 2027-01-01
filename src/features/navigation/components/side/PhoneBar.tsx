'use client'
import Link from '@/shared/lib/nav'
import type { Ref } from 'react'
import AppRefresh from '@/shared/ui/AppRefresh'
import { BykMark } from '@/shared/ui/BykMark'
import LanguageSwitch from '@/shared/ui/LanguageSwitch'
import ThemeToggle from '@/shared/ui/ThemeToggle'

/** The bar on top of the page on a phone: opens the menu and names the page. */
export function PhoneBar({
  title,
  open,
  onOpen,
  opener,
}: {
  title: string
  open: boolean
  onOpen: () => void
  opener: Ref<HTMLButtonElement>
}) {
  return (
    <header className="byk-topbar">
      <button
        type="button"
        ref={opener}
        onClick={onOpen}
        aria-label="Open menu"
        aria-expanded={open}
        aria-controls="byk-side"
        style={{
          width: 48,
          height: 48,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
          border: 'none',
          color: 'var(--byk-text)',
          cursor: 'pointer',
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M3 6h18M3 12h18M3 18h18" />
        </svg>
      </button>
      <Link
        href="/home"
        aria-label="MyLogistics home"
        style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}
      >
        <BykMark size={28} />
      </Link>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 700,
          fontSize: 14,
          letterSpacing: '0.03em',
          color: 'var(--byk-text)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </div>
      <AppRefresh compact />
      <span className="byk-tb-opt">
        <LanguageSwitch compact />
      </span>
      <span className="byk-tb-opt">
        <ThemeToggle />
      </span>
    </header>
  )
}
