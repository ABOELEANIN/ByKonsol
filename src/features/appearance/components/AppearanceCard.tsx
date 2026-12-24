'use client'
// Settings > APPEARANCE (21 Dec 2026): pick one of the ready-made themes, or build, save, edit and delete
// your own; plus text size and font. Saved to the user's account (see data/store.ts), so it follows them.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { apGet, apSave, type Ap } from '../data/store'
import { applyAndReload, AP_FONTS, AP_SIZES, previewTheme, resolveTheme } from '../lib/useAppearance'
import {
  COLOR_KEYS,
  COLOR_LABELS,
  DEFAULT_DARK,
  DEFAULT_LIGHT,
  isHex,
  PRESETS,
  type ThemeColors,
  type ThemeDef,
  type ThemeMode,
} from '../lib/themes'

const pop = "'Poppins',sans-serif"
const MAX_OWN = 20

const card: CSSProperties = {
  marginBottom: 24,
  background: 'var(--byk-surface)',
  border: '1px solid var(--byk-border)',
  borderRadius: 10,
  overflow: 'hidden',
}
const cardHeader: CSSProperties = {
  padding: '12px 20px',
  background: 'var(--byk-bg)',
  borderBottom: '1px solid var(--byk-border)',
  fontFamily: pop,
  fontWeight: 700,
  fontSize: 13,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
}
const block: CSSProperties = { padding: '12px 20px', borderBottom: '1px solid var(--byk-border)' }
const label: CSSProperties = { fontFamily: pop, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em' }
const hint: CSSProperties = { fontFamily: pop, fontSize: 11, color: 'var(--byk-dim)' }

function Pill({
  on,
  children,
  onClick,
  style,
  title,
}: {
  on?: boolean
  children: ReactNode
  onClick: () => void
  style?: CSSProperties
  title?: string
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={e => {
        e.preventDefault()
        e.stopPropagation()
        onClick()
      }}
      style={{
        padding: '4px 10px',
        borderRadius: 999,
        fontSize: 10,
        letterSpacing: '.08em',
        cursor: 'pointer',
        border: '1px solid ' + (on ? 'var(--byk-sky)' : 'var(--byk-line)'),
        color: on ? 'var(--byk-sky)' : 'var(--byk-sub)',
        background: on ? 'color-mix(in srgb, var(--byk-sky) 12%, transparent)' : 'transparent',
        fontWeight: on ? 600 : 400,
        fontFamily: pop,
        ...style,
      }}
    >
      {children}
    </button>
  )
}

/** A small picture of a theme: its page, a card, two text lines and the three accents. */
function Swatch({ t }: { t: ThemeColors }) {
  return (
    <span
      aria-hidden
      style={{
        display: 'block',
        height: 54,
        borderRadius: 6,
        background: t.bg,
        border: `1px solid ${t.border}`,
        padding: 6,
        position: 'relative',
      }}
    >
      <span
        style={{
          display: 'block',
          height: '100%',
          borderRadius: 4,
          background: t.surface,
          border: `1px solid ${t.border}`,
          padding: '5px 6px',
        }}
      >
        <span style={{ display: 'block', height: 4, width: '60%', borderRadius: 2, background: t.text }} />
        <span style={{ display: 'block', height: 3, width: '40%', borderRadius: 2, background: t.sub, marginTop: 4 }} />
        <span style={{ display: 'flex', gap: 3, marginTop: 6 }}>
          {[t.a1, t.a2, t.a3].map((c, i) => (
            <span key={i} style={{ width: 10, height: 6, borderRadius: 2, background: c }} />
          ))}
        </span>
      </span>
    </span>
  )
}

function Tile({
  t,
  on,
  onPick,
  name,
  own,
  children,
}: {
  t: ThemeColors
  on: boolean
  onPick: () => void
  name: ReactNode
  own?: boolean
  children?: ReactNode
}) {
  return (
    <div
      style={{
        border: '1px solid ' + (on ? 'var(--byk-sky)' : 'var(--byk-border)'),
        borderRadius: 8,
        padding: 6,
        background: on ? 'color-mix(in srgb, var(--byk-sky) 8%, transparent)' : 'transparent',
      }}
    >
      <button
        type="button"
        onClick={e => {
          e.preventDefault()
          e.stopPropagation()
          onPick()
        }}
        style={{
          display: 'block',
          width: '100%',
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          textAlign: 'start',
        }}
      >
        <Swatch t={t} />
        <span
          translate={own ? 'no' : undefined}
          style={{
            display: 'block',
            marginTop: 6,
            fontFamily: pop,
            fontSize: 10,
            letterSpacing: '.06em',
            fontWeight: on ? 700 : 500,
            color: on ? 'var(--byk-sky)' : 'var(--byk-text)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {on ? '✓ ' : ''}
          {name}
        </span>
      </button>
      {children}
    </div>
  )
}

const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))',
  gap: 10,
  marginTop: 10,
}

type Draft = ThemeDef & { isNew: boolean }

function chosenName(ap: Ap, current: ThemeDef) {
  if (ap.theme === 'system') return 'FOLLOW DEVICE'
  return `${current.name}${current.id === DEFAULT_DARK ? ' (DEFAULT)' : ''}`
}

const deviceTheme: ThemeColors = {
  ...PRESETS[0],
  surface: PRESETS[1].surface,
  text: PRESETS[0].text,
}

type Themes = ReturnType<typeof useThemes>
function ReadyThemes({ ready, chosen, choose }: Pick<Themes, 'ready' | 'chosen' | 'choose'>) {
  return (
    <div style={block}>
      <div style={label}>READY THEMES</div>
      <div style={hint}>Pick one. The whole app changes for you on every device you sign in on.</div>
      <div style={grid}>
        {PRESETS.map(p => (
          <Tile key={p.id} t={p} on={ready && chosen === p.id} onPick={() => choose({ theme: p.id })} name={p.name} />
        ))}
        <Tile
          t={deviceTheme}
          on={ready && chosen === 'system'}
          onPick={() => choose({ theme: 'system' })}
          name="FOLLOW DEVICE"
        />
      </div>
    </div>
  )
}

const BuildOwn = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={e => {
      e.preventDefault()
      e.stopPropagation()
      onClick()
    }}
    style={{
      minHeight: 84,
      border: '1px dashed var(--byk-muted)',
      borderRadius: 8,
      background: 'transparent',
      color: 'var(--byk-sky)',
      fontFamily: pop,
      fontSize: 11,
      letterSpacing: '.06em',
      cursor: 'pointer',
    }}
  >
    + BUILD MY OWN
  </button>
)

/** One line with a name and the values to choose from */
const Choice = ({ name, children }: { name: string; children: ReactNode }) => (
  <div
    style={{
      ...block,
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      flexWrap: 'wrap',
    }}
  >
    <span style={label}>{name}</span>
    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{children}</span>
  </div>
)

/** The look of this person: what is saved, and the theme that is being built */
function useThemes() {
  const [ap, setAp] = useState<Ap>({})
  const [ready, setReady] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [msg, setMsg] = useState('')
  const [sure, setSure] = useState('') // theme id waiting for a second DELETE press
  useEffect(() => {
    setAp(apGet())
    setReady(true)
  }, [])

  const own = ap.custom || []
  const current = resolveTheme(ap)
  const chosen = ap.theme === 'system' ? 'system' : current.id

  const choose = (patch: Partial<Ap>) => applyAndReload(apSave({ ...ap, ...patch }))

  const startDraft = (from: ThemeDef, isNew: boolean) => {
    const d: Draft = isNew
      ? { ...from, id: 'own-' + Date.now().toString(36), name: 'MY THEME ' + (own.length + 1), isNew: true }
      : { ...from, isNew: false }
    setDraft(d)
    setMsg('')
    previewTheme(ap, d)
  }
  const editDraft = (patch: Partial<Draft>) => {
    if (!draft) return
    const d = { ...draft, ...patch }
    setDraft(d)
    if (COLOR_KEYS.every(k => isHex(d[k]))) previewTheme(ap, d)
  }
  const cancelDraft = () => {
    setDraft(null)
    applyAndReload(ap) // back to the saved look
  }
  const saveDraft = () => {
    if (!draft) return
    if (!COLOR_KEYS.every(k => isHex(draft[k]))) {
      setMsg('Each colour must be written as #RRGGBB')
      return
    }
    const name = draft.name.trim().toUpperCase().slice(0, 40) || 'MY THEME'
    const { isNew: _n, ...t } = { ...draft, name }
    // a theme deleted while it was being edited is kept as a new one
    const kept = own.some(o => o.id === t.id)
    const list = kept ? own.map(o => (o.id === t.id ? t : o)) : [...own, t]
    if (list.length > MAX_OWN) {
      setMsg('You can keep up to 20 themes of your own. Delete one first.')
      return
    }
    choose({ custom: list, theme: t.id })
  }
  const remove = (t: ThemeDef) => {
    if (sure !== t.id) {
      setSure(t.id)
      return
    }
    setSure('')
    const list = own.filter(o => o.id !== t.id)
    if (ap.theme === t.id) choose({ custom: list, theme: t.mode === 'light' ? DEFAULT_LIGHT : DEFAULT_DARK })
    else setAp(apSave({ ...ap, custom: list }))
  }

  return {
    ap,
    ready,
    own,
    current,
    chosen,
    sure,
    choose,
    remove,
    draft,
    msg,
    startDraft,
    editDraft,
    cancelDraft,
    saveDraft,
  }
}

export default function AppearanceCard() {
  const {
    ap,
    ready,
    own,
    current,
    chosen,
    sure,
    choose,
    remove,
    draft,
    msg,
    startDraft,
    editDraft,
    cancelDraft,
    saveDraft,
  } = useThemes()

  return (
    <div style={card} data-byk-ap="">
      <div style={cardHeader}>APPEARANCE</div>
      <div style={{ ...block, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={label}>THEME</span>
        <span
          translate={current.id.startsWith('own-') ? 'no' : undefined}
          style={{ fontFamily: pop, fontSize: 14, color: 'var(--byk-sky)' }}
        >
          {ready ? chosenName(ap, current) : 'VOID DARK'}
        </span>
      </div>

      <ReadyThemes {...{ ready, chosen, choose }} />
      <div style={block}>
        <div style={label}>MY THEMES</div>
        <div style={hint}>Build your own theme: start from any theme and change its colours.</div>
        <div style={grid}>
          {own.map(o => (
            <Tile key={o.id} t={o} on={chosen === o.id} onPick={() => choose({ theme: o.id })} name={o.name} own>
              <span style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                <Pill onClick={() => startDraft(o, false)}>EDIT</Pill>
                <Pill onClick={() => remove(o)} style={{ color: '#ef4444' }}>
                  {sure === o.id ? 'SURE?' : 'DELETE'}
                </Pill>
              </span>
            </Tile>
          ))}
          {!draft && <BuildOwn onClick={() => startDraft(current, true)} />}
        </div>
        {draft && (
          <Editor
            draft={draft}
            all={[...PRESETS, ...own]}
            edit={editDraft}
            onSave={saveDraft}
            onCancel={cancelDraft}
            msg={msg}
          />
        )}
      </div>

      <Choice name="TEXT SIZE">
        {AP_SIZES.map(([v, t]) => (
          <Pill key={v} on={(ap.size || 100) === v} onClick={() => choose({ size: v })}>
            {t}
          </Pill>
        ))}
      </Choice>
      <Choice name="FONT">
        {Object.entries(AP_FONTS).map(([k, [t, fam]]) => (
          <Pill
            key={k}
            on={(ap.font || 'poppins') === k}
            onClick={() => choose({ font: k })}
            style={{ fontFamily: fam }}
          >
            {t}
          </Pill>
        ))}
      </Choice>
      <div
        style={{
          ...block,
          borderBottom: 'none',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <span style={hint}>SAVED TO YOUR ACCOUNT</span>
        <Pill onClick={() => choose({ theme: DEFAULT_DARK, size: 100, font: 'poppins' })}>RESET TO DEFAULT</Pill>
      </div>
    </div>
  )
}

function Editor({
  draft,
  all,
  edit,
  onSave,
  onCancel,
  msg,
}: {
  draft: Draft
  all: ThemeDef[]
  edit: (p: Partial<Draft>) => void
  onSave: () => void
  onCancel: () => void
  msg: string
}) {
  const input: CSSProperties = {
    background: 'var(--byk-bg)',
    border: '1px solid var(--byk-border)',
    borderRadius: 6,
    color: 'var(--byk-text)',
    fontFamily: pop,
    fontSize: 12,
    padding: '6px 8px',
  }
  return (
    <div
      style={{
        marginTop: 14,
        border: '1px solid var(--byk-sky)',
        borderRadius: 8,
        padding: 14,
        display: 'grid',
        gap: 10,
      }}
    >
      <div style={{ ...label, color: 'var(--byk-sky)' }}>{draft.isNew ? 'BUILD MY OWN THEME' : 'EDIT THEME'}</div>
      <div style={hint}>The app shows your colours while you choose. Nothing is kept until you press SAVE AND USE.</div>
      <label style={{ display: 'grid', gap: 4 }}>
        <span style={label}>THEME NAME</span>
        <input
          translate="no"
          value={draft.name}
          maxLength={40}
          onChange={e => edit({ name: e.target.value })}
          style={input}
        />
      </label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={label}>BASE</span>
        {(['dark', 'light'] as ThemeMode[]).map(m => (
          <Pill key={m} on={draft.mode === m} onClick={() => edit({ mode: m })}>
            {m === 'dark' ? 'DARK' : 'LIGHT'}
          </Pill>
        ))}
        <span style={{ ...label, marginInlineStart: 12 }}>START FROM</span>
        <select
          value=""
          onChange={e => {
            const f = all.find(t => t.id === e.target.value)
            if (f) {
              const p: Partial<Draft> = { mode: f.mode }
              for (const k of COLOR_KEYS) p[k] = f[k]
              edit(p)
            }
          }}
          style={input}
        >
          <option value="">—</option>
          {all.map(t => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
        {COLOR_KEYS.map(k => (
          <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="color"
              value={isHex(draft[k]) ? draft[k] : '#000000'}
              onChange={e => edit({ [k]: e.target.value } as Partial<Draft>)}
              style={{
                width: 34,
                height: 26,
                border: '1px solid var(--byk-border)',
                borderRadius: 4,
                background: 'none',
                padding: 0,
                cursor: 'pointer',
              }}
            />
            <span style={{ ...label, flex: 1 }}>{COLOR_LABELS[k]}</span>
            <input
              translate="no"
              value={draft[k]}
              maxLength={7}
              onChange={e => edit({ [k]: e.target.value.trim().toLowerCase() } as Partial<Draft>)}
              style={{
                ...input,
                width: 82,
                fontSize: 11,
                borderColor: isHex(draft[k]) ? 'var(--byk-border)' : '#ef4444',
              }}
            />
          </label>
        ))}
      </div>
      <Swatch t={draft} />
      {msg && <div style={{ ...hint, color: '#ef4444' }}>{msg}</div>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <Pill onClick={onCancel}>CANCEL</Pill>
        <Pill on onClick={onSave}>
          SAVE AND USE
        </Pill>
      </div>
    </div>
  )
}
