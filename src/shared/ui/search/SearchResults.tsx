'use client'
// The list under the portal search: the kinds to choose from, the last searches and the finds.
import type { Hit } from './places'
import { SCOPES, typeColor, typeHeading } from './places'
import type { Search } from './useGlobalSearch'

const font = "'Poppins',sans-serif"

function Scopes({ m }: { m: Search }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        padding: '10px 12px',
        borderBottom: '1px solid var(--byk-border)',
      }}
    >
      {SCOPES.map(s => (
        <button
          key={s.key}
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={() => m.setScope(s.key)}
          aria-pressed={m.scope === s.key}
          style={{
            background: m.scope === s.key ? 'rgba(18,154,241,0.14)' : 'transparent',
            border: `1px solid ${m.scope === s.key ? '#129AF1' : 'var(--byk-border)'}`,
            color: m.scope === s.key ? '#129AF1' : 'var(--byk-sub)',
            borderRadius: 999,
            padding: '3px 10px',
            fontFamily: font,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}

function Recent({ m }: { m: Search }) {
  return (
    <div
      style={{
        padding: '8px 12px',
        borderBottom: '1px solid var(--byk-border)',
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        alignItems: 'center',
      }}
    >
      <span
        style={{
          fontFamily: font,
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
          marginInlineEnd: 4,
        }}
      >
        RECENT
      </span>
      {m.recent.map(r => (
        <button
          key={r}
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={() => m.setQ(r)}
          style={{
            background: 'transparent',
            border: '1px solid var(--byk-border)',
            color: 'var(--byk-sub)',
            borderRadius: 6,
            padding: '2px 8px',
            fontFamily: font,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          {r}
        </button>
      ))}
    </div>
  )
}

function Nothing({ m }: { m: Search }) {
  return (
    <div style={{ padding: '18px 14px', fontFamily: font, fontSize: 14, color: 'var(--byk-sub)' }}>
      {m.loading
        ? 'Searching…'
        : m.needle.length < 2
          ? 'Keep typing to search organizations, people and shipments.'
          : `Nothing matches "${m.q.trim()}". Try an organization name, a username, a shipment reference or a tax ID.`}
    </div>
  )
}

function highlight(text: string, needle: string) {
  if (!needle) return text
  const i = text.toLowerCase().indexOf(needle)
  if (i < 0) return text
  return (
    <>
      {text.slice(0, i)}
      <mark style={{ background: 'rgba(18,154,241,0.25)', color: 'inherit', borderRadius: 2 }}>
        {text.slice(i, i + needle.length)}
      </mark>
      {text.slice(i + needle.length)}
    </>
  )
}

function Find({ m, h, i }: { m: Search; h: Hit; i: number }) {
  const on = i === m.active
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the search box above has the focus: arrows choose, Enter opens (useGlobalSearch)
    <div
      id={`byk-s-${i}`}
      role="option"
      aria-selected={on}
      onMouseDown={e => e.preventDefault()}
      onMouseEnter={() => m.setActive(i)}
      onClick={() => m.go(h)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 14px',
        cursor: 'pointer',
        background: on ? 'rgba(18,154,241,0.1)' : 'transparent',
        borderInlineStart: `2px solid ${on ? '#129AF1' : 'transparent'}`,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          background: typeColor(h.type) || '#94A3B8',
          flexShrink: 0,
        }}
      />
      <span style={{ minWidth: 0, flex: 1 }}>
        <span
          style={{
            display: 'block',
            fontFamily: font,
            fontSize: 14,
            color: 'var(--byk-text)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {highlight(h.title, m.needle)}
        </span>
        {h.sub && (
          <span
            style={{
              display: 'block',
              fontFamily: font,
              fontSize: 13,
              color: 'var(--byk-dim)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {h.sub}
          </span>
        )}
      </span>
      {on && <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }}>ENTER</span>}
    </div>
  )
}

function Keys() {
  return (
    <div
      style={{
        padding: '8px 14px',
        borderTop: '1px solid var(--byk-border)',
        fontFamily: font,
        fontSize: 12,
        color: 'var(--byk-dim)',
        letterSpacing: '0.03em',
        display: 'flex',
        gap: 14,
        flexWrap: 'wrap',
      }}
    >
      <span>↑↓ MOVE</span>
      <span>ENTER OPEN</span>
      <span>TAB AUTOFILL</span>
      <span>ESC CLOSE</span>
    </div>
  )
}

export function SearchResults({ m }: { m: Search }) {
  return (
    <div
      style={{
        position: 'absolute',
        insetInlineStart: 0,
        insetInlineEnd: 0,
        top: 'calc(100% + 6px)',
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 10,
        boxShadow: '0 18px 40px rgba(0,0,0,0.35)',
        maxHeight: '70vh',
        overflowY: 'auto',
      }}
    >
      <Scopes m={m} />
      {!m.needle && m.recent.length > 0 && <Recent m={m} />}
      {m.failed ? (
        <div role="alert" style={{ padding: '12px 14px', fontFamily: font, fontSize: 14, color: 'var(--byk-sub)' }}>
          Something went wrong. Please try again.
        </div>
      ) : (
        m.hits.length === 0 && <Nothing m={m} />
      )}
      <div id="byk-search-list" role="listbox" aria-label="Search the portal">
        {m.groups.map(g => (
          <div key={g.type} role="group" aria-label={typeHeading(g.type)}>
            <div
              role="presentation"
              style={{
                padding: '8px 14px 4px',
                fontFamily: font,
                fontSize: 12,
                color: typeColor(g.type) || 'var(--byk-dim)',
                letterSpacing: '0.03em',
              }}
            >
              {typeHeading(g.type)}
            </div>
            {g.items.map((h, k) => (
              <Find key={`${h.type}-${h.id}`} m={m} h={h} i={g.first + k} />
            ))}
          </div>
        ))}
      </div>
      <Keys />
    </div>
  )
}
