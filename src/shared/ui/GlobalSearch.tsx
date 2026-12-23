'use client'
import { SEARCH_RECENT_KEY as RECENT_KEY } from '@/infra/cache/privateKeys'
import AppRefresh from './AppRefresh'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Portal search for the Portal Super Admin and Portal Admins.
 * Finds pages and actions straight away, and companies, people, shipments, master data, processes and email from the server.
 * Autofill: the best match is completed in grey as you type; Tab or → accepts it. Ctrl/⌘ K or / jumps here from anywhere.
 */
type Hit = { type: string; id: string; title: string; sub?: string; href: string; keys?: string }

const PAGES: Hit[] = [
  ['Home', '/home', 'start landing'],
  ['Corporate Personal Inbox', '/inbox/personal', 'email mail messages my inbox personal'],
  ['Corporate Shared Inbox', '/inbox/shared', 'email mail messages shared mailbox function'],
  ['Dashboard', '/dashboard', 'kpi overview numbers'],
  ['Shipments', '/shipments', 'FOU FIN LOU LIN foreign local inbound outbound'],
  ['Purchase Orders', '/orders/purchase', 'PO purchasing suppliers vendors buy'],
  ['Sales Orders', '/orders/sales', 'SO sales customers clients sell'],
  ['My Portal', '/portal', 'queue tasks my work'],
  ['Processes', '/templates', 'templates workflow flow builder'],
  ['Step Assignment', '/assignments', 'assign steps owners'],
  [
    'External Organizations',
    '/external-organizations',
    'external organizations partners parties LSP forwarder broker trucker supplier vendor customer',
  ],
  ['Organisation', '/organisation', 'org chart structure sso'],
  ['Departments', '/organisation', 'teams functions members'],
  ['Email Setup', '/email-setup', 'mailbox gmail outlook microsoft google oauth imap smtp'],
  ['Settings', '/settings', 'ai key preferences'],
  ['Organizations', '/platform/organizations', 'organizations organisations companies clients tenants customers'],
  ['Users & Logins', '/admin/access', 'people accounts passwords reset'],
  ['WhatsApp', '/whatsapp', 'whatsapp link phone mobile alerts messages'],
  ['Website', '/platform/website', 'public site content'],
  ['AI Logistics Manager', '/platform/learning', 'ai logistics manager learning engine knowledge training silent'],
  ['Admin Overview', '/admin', 'administration'],
  ['Process Map', '/admin/process-map', 'map flows'],
  ['Master Data', '/admin/master-data', 'countries ports airports uom codes tables'],
  ['Locations', '/admin/locations', 'warehouses sites ports'],
  ['Goods & Services', '/admin/goods&services', 'items products sku hs codes'],
  ['Change Log', '/admin/change-log', 'audit history'],
  ['Tools', '/admin/tools', 'utilities'],
].map(([title, href, keys]) => ({ type: 'Page', id: href, title, href, keys }))

const ACTIONS: Hit[] = [
  ['New shipment', '/shipments/new', 'create add booking'],
  ['Download purchase order form', '/orders/purchase', 'excel template upload import po'],
  ['Download sales order form', '/orders/sales', 'excel template upload import so'],
  ['New organization', '/platform/organizations', 'organization organisation company create add client tenant'],
  ['Reset a Logistics Manager password', '/admin/access?q=logistics%20manager', 'password login forgot'],
  ['People awaiting a login', '/admin/access?status=awaiting', 'invites pending create login'],
  ['New external organization', '/external-organizations/new', 'create add lsp partner external organization'],
  ['Connect a mailbox', '/email-setup', 'email gmail outlook'],
].map(([title, href, keys]) => ({ type: 'Action', id: `a:${title}`, title, href, keys }))

const SCOPES: { key: string; label: string; types: string[] }[] = [
  { key: 'all', label: 'Everything', types: [] },
  { key: 'pages', label: 'Pages & actions', types: ['Page', 'Action'] },
  { key: 'companies', label: 'Organizations', types: ['Organization'] },
  { key: 'people', label: 'People', types: ['Person'] },
  { key: 'shipments', label: 'Shipments', types: ['Shipment'] },
  { key: 'orders', label: 'Orders', types: ['Purchase order', 'Sales order'] },
  {
    key: 'data',
    label: 'Master data',
    types: ['External organization', 'Party', 'Location', 'Goods/service', 'Department', 'Process'],
  },
  { key: 'email', label: 'Email', types: ['Email'] },
]
const TYPE_COLOR: Record<string, string> = {
  Page: '#94A3B8',
  Action: '#22C55E',
  Company: '#A855F7',
  Person: '#38BDF8',
  Shipment: '#F97316',
  Partner: '#FBBF24',
  Party: '#FBBF24',
  'Purchase order': '#F97316',
  'Sales order': '#22C55E',
  Location: '#2DD4BF',
  Item: '#2DD4BF',
  Process: '#6366F1',
  Department: '#6366F1',
  Email: '#EC4899',
}
const GROUP_LABEL: Record<string, string> = {
  Page: 'PAGES',
  Action: 'ACTIONS',
  Company: 'ORGANIZATIONS',
  Person: 'PEOPLE',
  Shipment: 'SHIPMENTS',
  'Purchase order': 'PURCHASE ORDERS',
  'Sales order': 'SALES ORDERS',
  Partner: 'EXTERNAL ORGANIZATIONS',
  Party: 'PARTIES',
  Location: 'LOCATIONS',
  'Goods/service': 'GOODS & SERVICES',
  Process: 'PROCESSES',
  Department: 'DEPARTMENTS',
  Email: 'EMAIL',
}

function score(h: Hit, q: string) {
  const t = h.title.toLowerCase()
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (t.split(/[\s&/-]+/).some(w => w.startsWith(q))) return 60
  if (t.includes(q)) return 40
  if (
    (h.keys || '')
      .toLowerCase()
      .split(' ')
      .some(w => w.startsWith(q))
  )
    return 25
  if ((h.sub || '').toLowerCase().includes(q)) return 20
  return 0
}

export default function GlobalSearch() {
  const router = useRouter()
  const box = useRef<HTMLInputElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState('all')
  const [remote, setRemote] = useState<Hit[]>([])
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<string[]>([])

  useEffect(() => {
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'))
    } catch {
      /* storage unavailable */
    }
  }, [])

  // Ctrl/⌘ K or / focuses the search from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        /input|textarea|select/i.test((e.target as HTMLElement)?.tagName || '') ||
        (e.target as HTMLElement)?.isContentEditable
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault()
        box.current?.focus()
        setOpen(true)
      }
    }
    const onClick = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [])

  // Server search, debounced
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setRemote([])
      setLoading(false)
      return
    }
    setLoading(true)
    const ctl = new AbortController()
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then(r => r.json())
        .then(j => setRemote(j.hits || []))
        .catch(() => {})
        .finally(() => setLoading(false))
    }, 180)
    return () => {
      clearTimeout(t)
      ctl.abort()
    }
  }, [q])

  const needle = q.trim().toLowerCase()
  const hits = useMemo(() => {
    const types = SCOPES.find(s => s.key === scope)?.types || []
    const inScope = (h: Hit) => !types.length || types.includes(h.type)
    if (!needle) return [...ACTIONS, ...PAGES].filter(inScope).slice(0, 12)
    const local = [...ACTIONS, ...PAGES].map(h => ({ h, s: score(h, needle) })).filter(x => x.s > 0)
    const server = remote.map(h => ({ h, s: score(h, needle) + 10 }))
    return [...server, ...local]
      .filter(x => inScope(x.h))
      .sort((a, b) => b.s - a.s)
      .map(x => x.h)
      .slice(0, 30)
  }, [needle, remote, scope])

  useEffect(() => {
    setActive(0)
  }, [needle, scope])
  const flat = useMemo(() => {
    const order: string[] = []
    const m = new Map<string, Hit[]>()
    for (const h of hits) {
      if (!m.has(h.type)) {
        m.set(h.type, [])
        order.push(h.type)
      }
      m.get(h.type)!.push(h)
    }
    return order.flatMap(t => m.get(t)!)
  }, [hits])

  // Autofill: complete the best match whose title starts with what was typed
  const completion = useMemo(() => {
    if (!needle) return ''
    const best = hits.find(h => h.title.toLowerCase().startsWith(needle))
    return best ? best.title.slice(q.length) : ''
  }, [hits, needle, q.length])

  function go(h: Hit) {
    const term = q.trim()
    if (term) {
      const next = [term, ...recent.filter(r => r.toLowerCase() !== term.toLowerCase())].slice(0, 8)
      setRecent(next)
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      } catch {
        /* storage unavailable */
      }
    }
    setOpen(false)
    setQ('')
    box.current?.blur()
    router.push(h.href)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if ((e.key === 'Tab' || (e.key === 'ArrowRight' && box.current?.selectionStart === q.length)) && completion) {
      e.preventDefault()
      setQ(q + completion)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive(a => Math.min(a + 1, flat.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(a => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault()
      go(flat[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
      box.current?.blur()
    }
  }

  const mono = "'Poppins',sans-serif"
  const exo = "'Poppins',sans-serif"
  // Group by kind, in the order the kinds first appear
  const grouped: { type: string; items: { h: Hit; i: number }[] }[] = []
  for (const h of hits) {
    let g = grouped.find(x => x.type === h.type)
    if (!g) {
      g = { type: h.type, items: [] }
      grouped.push(g)
    }
    g.items.push({ h, i: -1 })
  }
  let n = 0
  for (const g of grouped) for (const it of g.items) it.i = n++

  return (
    <div
      ref={wrap}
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
        style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', zIndex: 1 }}
      >
        <AppRefresh />
      </div>
      <div style={{ position: 'relative', maxWidth: 760 }}>
        <span
          aria-hidden
          style={{
            position: 'absolute',
            left: 12,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--byk-dim)',
            fontSize: 14,
            pointerEvents: 'none',
          }}
        >
          ⌕
        </span>
        {/* Grey autofill text sits behind the input */}
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 0,
            padding: '9px 70px 9px 34px',
            fontFamily: exo,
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
          ref={box}
          value={q}
          onChange={e => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded={open}
          aria-controls="byk-search-list"
          aria-autocomplete="both"
          aria-label="Search the portal"
          aria-activedescendant={open && flat[active] ? `byk-s-${active}` : undefined}
          placeholder="Search organizations, people, shipments, pages…"
          spellCheck={false}
          autoComplete="off"
          style={{
            width: '100%',
            background: 'transparent',
            position: 'relative',
            border: '1px solid var(--byk-border)',
            borderRadius: 8,
            padding: '9px 70px 9px 34px',
            color: 'var(--byk-text)',
            fontFamily: exo,
            fontSize: 14,
            outline: 'none',
          }}
        />
        <span
          style={{
            position: 'absolute',
            right: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            fontFamily: mono,
            fontSize: 12,
            color: 'var(--byk-dim)',
            border: '1px solid var(--byk-border)',
            borderRadius: 4,
            padding: '2px 6px',
            pointerEvents: 'none',
          }}
        >
          {loading ? '…' : completion && open ? 'TAB' : 'CTRL K'}
        </span>

        {open && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 'calc(100% + 6px)',
              background: 'var(--byk-surface)',
              border: '1px solid var(--byk-border)',
              borderRadius: 10,
              boxShadow: '0 18px 40px rgba(0,0,0,0.35)',
              maxHeight: '70vh',
              overflowY: 'auto',
            }}
          >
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
                  onClick={() => setScope(s.key)}
                  aria-pressed={scope === s.key}
                  style={{
                    background: scope === s.key ? 'rgba(56,189,248,0.14)' : 'transparent',
                    border: `1px solid ${scope === s.key ? '#38BDF8' : 'var(--byk-border)'}`,
                    color: scope === s.key ? '#38BDF8' : 'var(--byk-sub)',
                    borderRadius: 999,
                    padding: '3px 10px',
                    fontFamily: exo,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {!needle && recent.length > 0 && (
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
                    fontFamily: mono,
                    fontSize: 12,
                    color: 'var(--byk-dim)',
                    letterSpacing: '0.03em',
                    marginRight: 4,
                  }}
                >
                  RECENT
                </span>
                {recent.map(r => (
                  <button
                    key={r}
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => setQ(r)}
                    style={{
                      background: 'transparent',
                      border: '1px solid var(--byk-border)',
                      color: 'var(--byk-sub)',
                      borderRadius: 6,
                      padding: '2px 8px',
                      fontFamily: exo,
                      fontSize: 13,
                      cursor: 'pointer',
                    }}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            {hits.length === 0 && (
              <div style={{ padding: '18px 14px', fontFamily: exo, fontSize: 14, color: 'var(--byk-sub)' }}>
                {loading
                  ? 'Searching…'
                  : needle.length < 2
                    ? 'Keep typing to search organizations, people and shipments.'
                    : `Nothing matches "${q.trim()}". Try an organization name, a username, a shipment reference or a tax ID.`}
              </div>
            )}

            <div id="byk-search-list" role="listbox" aria-label="Search the portal">
              {grouped.map(g => (
                <div key={g.type} role="group" aria-label={GROUP_LABEL[g.type] || g.type.toUpperCase()}>
                  <div
                    role="presentation"
                    style={{
                      padding: '8px 14px 4px',
                      fontFamily: mono,
                      fontSize: 12,
                      color: TYPE_COLOR[g.type] || 'var(--byk-dim)',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {GROUP_LABEL[g.type] || g.type.toUpperCase()}
                  </div>
                  {g.items.map(({ h, i }) => {
                    const on = i === active
                    return (
                      <div
                        key={`${h.type}-${h.id}`}
                        id={`byk-s-${i}`}
                        role="option"
                        aria-selected={on}
                        onMouseDown={e => e.preventDefault()}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(h)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 14px',
                          cursor: 'pointer',
                          background: on ? 'rgba(56,189,248,0.1)' : 'transparent',
                          borderLeft: `2px solid ${on ? '#38BDF8' : 'transparent'}`,
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            background: TYPE_COLOR[h.type] || '#94A3B8',
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ minWidth: 0, flex: 1 }}>
                          <span
                            style={{
                              display: 'block',
                              fontFamily: exo,
                              fontSize: 14,
                              color: 'var(--byk-text)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {highlight(h.title, needle)}
                          </span>
                          {h.sub && (
                            <span
                              style={{
                                display: 'block',
                                fontFamily: exo,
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
                        {on && <span style={{ fontFamily: mono, fontSize: 12, color: 'var(--byk-dim)' }}>ENTER</span>}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
            <div
              style={{
                padding: '8px 14px',
                borderTop: '1px solid var(--byk-border)',
                fontFamily: mono,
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
          </div>
        )}
      </div>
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
      <mark style={{ background: 'rgba(56,189,248,0.25)', color: 'inherit', borderRadius: 2 }}>
        {text.slice(i, i + needle.length)}
      </mark>
      {text.slice(i + needle.length)}
    </>
  )
}
