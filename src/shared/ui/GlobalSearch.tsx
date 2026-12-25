'use client'
import { AppIcon } from './PageIcon'
import AppRefresh from './AppRefresh'
import { SearchResults } from './search/SearchResults'
import { useGlobalSearch, type Search } from './search/useGlobalSearch'

const font = "'Poppins',sans-serif"

/** The field: the grey completion behind it, and the key to press at its end. */
function SearchField({ m }: { m: Search }) {
  const { q, open, completion, active } = m
  return (
    <>
      <span
        aria-hidden
        style={{
          position: 'absolute',
          insetInlineStart: 10,
          top: '50%',
          transform: 'translateY(-50%)',
          pointerEvents: 'none',
        }}
      >
        <AppIcon name="search" size={18} style={{ display: 'block' }} />
      </span>
      {/* Grey autofill text sits behind the input */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          paddingBlock: '9px',
          paddingInline: '34px 70px',
          fontFamily: font,
          fontSize: 14,
          whiteSpace: 'pre',
          overflow: 'hidden',
          pointerEvents: 'none',
          border: '1px solid transparent',
        }}
      >
        <span style={{ color: 'transparent' }}>{q}</span>
        <span style={{ color: 'var(--byk-dim)' }}>{open ? completion : ''}</span>
      </div>
      <input
        ref={m.box}
        value={q}
        onChange={e => {
          m.setQ(e.target.value)
          m.setOpen(true)
        }}
        onFocus={() => m.setOpen(true)}
        onKeyDown={m.onKeyDown}
        role="combobox"
        aria-expanded={open}
        aria-controls="byk-search-list"
        aria-autocomplete="both"
        aria-label="Search the portal"
        aria-activedescendant={open && m.flat[active] ? `byk-s-${active}` : undefined}
        placeholder="Search organizations, people, shipments, pages…"
        spellCheck={false}
        autoComplete="off"
        style={{
          width: '100%',
          background: 'transparent',
          position: 'relative',
          border: '1px solid var(--byk-border)',
          borderRadius: 8,
          paddingBlock: '9px',
          paddingInline: '34px 70px',
          color: 'var(--byk-text)',
          fontFamily: font,
          fontSize: 14,
          outline: 'none',
        }}
      />
      <span
        style={{
          position: 'absolute',
          insetInlineEnd: 10,
          top: '50%',
          transform: 'translateY(-50%)',
          fontFamily: font,
          fontSize: 12,
          color: 'var(--byk-dim)',
          border: '1px solid var(--byk-border)',
          borderRadius: 4,
          padding: '2px 6px',
          pointerEvents: 'none',
        }}
      >
        {m.loading ? '…' : completion && open ? 'TAB' : 'CTRL K'}
      </span>
    </>
  )
}

/**
 * Portal search for the Portal Super Admin and Portal Admins.
 * Finds pages and actions straight away, and organizations, people, shipments, master data, processes and email from the server.
 * Autofill: the best match is completed in grey as you type; Tab or → accepts it. Ctrl/⌘ K or / jumps here from anywhere.
 */
export default function GlobalSearch() {
  const m = useGlobalSearch()
  return (
    <div
      ref={m.wrap}
      className="byk-search"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 40,
        background: 'var(--byk-bg)',
        borderBottom: '1px solid var(--byk-border)',
        padding: '10px 32px',
      }}
    >
      <div
        className="byk-apprefresh-wrap"
        style={{ position: 'absolute', insetInlineEnd: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
      >
        <AppRefresh />
      </div>
      <div style={{ position: 'relative', maxWidth: 760 }}>
        <SearchField m={m} />
        {m.open && <SearchResults m={m} />}
      </div>
    </div>
  )
}
