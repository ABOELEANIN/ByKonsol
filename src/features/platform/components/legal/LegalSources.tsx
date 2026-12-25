'use client'
import type { Db } from '@/infra/supabase/types'
import { lexQuerySave, lexSourceSave } from '../../data/platform'
import { useState } from 'react'
import { Badge, Btn, C, Drawer, Field, Input, Select, Td, Th, errMsg, exo } from '@/shared/ui/kit'
import { LegalRow, langList, TIER_COLOR, when, Row, Link } from './legal-shared'

const LANGS = [
  { value: 'ar', label: 'Arabic' },
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'French' },
]

const TIERS = [
  { value: 'A', label: 'A · official (gazette, ministry, authority, treaty body)' },
  { value: 'B', label: 'B · professional body, law firm, international organisation' },
  { value: 'C', label: 'C · press' },
  { value: 'D', label: 'D · social media, groups (signals only)' },
]

const KINDS = [
  { value: 'monitor', label: 'Watch for news and changes' },
  { value: 'corpus', label: 'Archive of laws (backfill)' },
  { value: 'treaty', label: 'Treaties and conventions' },
  { value: 'licence_gated', label: 'Needs subscription (public index only)' },
]

const CADENCES = [
  { value: 'hourly', label: 'Every hour' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]

function SourceDrawer({
  supabase,
  flash,
  src,
  onClose,
  onSaved,
}: {
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  src: LegalRow | null
  onClose: () => void
  onSaved: () => void
}) {
  const [f, setF] = useState<SourceForm>(() =>
    src
      ? {
          name: src.name ?? '',
          url: src.url ?? '',
          tier: src.tier ?? 'A',
          kind: src.kind ?? 'monitor',
          lang: langList(src.lang),
          cadence: src.cadence ?? 'weekly',
          active: !!src.active,
          notes: src.notes ?? '',
        }
      : { name: '', url: '', tier: 'A', kind: 'monitor', lang: ['ar'], cadence: 'weekly', active: true, notes: '' },
  )
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: unknown) => setF(x => ({ ...x, [k]: v }))
  const toggleLang = (l: string) => set('lang', f.lang.includes(l) ? f.lang.filter(x => x !== l) : [...f.lang, l])
  const save = async () => {
    setBusy(true)
    const { error } = await lexSourceSave(supabase, {
      p_id: src?.id ?? null,
      p_name: f.name,
      p_url: f.url,
      p_tier: f.tier,
      p_kind: f.kind,
      p_langs: f.lang,
      p_cadence: f.cadence,
      p_active: f.active,
      p_notes: f.notes || null,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(src ? 'Source saved' : 'Source added — checked on the next run')
    onSaved()
    onClose()
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="WATCHED SOURCE"
      title={src ? src.name : 'Add a source to watch'}
      width={520}
      footer={
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Btn variant="ghost" onClick={onClose}>
            CANCEL
          </Btn>
          <Btn onClick={save} disabled={busy || !f.name.trim() || !f.url.trim()}>
            {busy ? 'SAVING…' : src ? 'SAVE SOURCE' : 'ADD SOURCE'}
          </Btn>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field label="Name" required>
          <Input
            value={f.name}
            onChange={e => set('name', e.target.value)}
            placeholder="e.g. Alexandria Port Authority"
          />
        </Field>
        <Field label="Link" required>
          <Input value={f.url} onChange={e => set('url', e.target.value)} placeholder="https://…" dir="ltr" />
        </Field>
        <Field label="How reliable is it?">
          <Select value={f.tier} onChange={v => set('tier', v)} options={TIERS} />
        </Field>
        <Field label="What is it for?">
          <Select value={f.kind} onChange={v => set('kind', v)} options={KINDS} />
        </Field>
        <Field label="How often to check">
          <Select value={f.cadence} onChange={v => set('cadence', v)} options={CADENCES} />
        </Field>
        <Field label="Languages on the site">
          <div style={{ display: 'flex', gap: 14, fontFamily: exo, fontSize: 14, color: C.text }}>
            {LANGS.map(l => (
              <label key={l.value} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={f.lang.includes(l.value)} onChange={() => toggleLang(l.value)} />
                {l.label}
              </label>
            ))}
          </div>
        </Field>
        <Field label="What to look for there (optional)">
          <Input
            value={f.notes || ''}
            onChange={e => set('notes', e.target.value)}
            placeholder="e.g. circulars on release of goods"
          />
        </Field>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontFamily: exo, fontSize: 14, color: C.text }}>
          <input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} /> Watch this source
        </label>
        {f.tier === 'D' && (
          <div style={{ fontFamily: exo, fontSize: 13, color: C.amber }}>
            Tier D content is kept only as unconfirmed signals until an official source confirms it.
          </div>
        )}
      </div>
    </Drawer>
  )
}

/** The add/edit source form. */
type SourceForm = {
  name: string
  url: string
  tier: string
  kind: string
  lang: string[]
  cadence: string
  active: boolean
  notes: string
}

export function SourcesEditor({
  supabase,
  flash,
  sources,
  onChanged,
}: {
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  sources: LegalRow[]
  onChanged: () => void
}) {
  const [edit, setEdit] = useState<LegalRow | null | undefined>(undefined)
  const toggle = async (s: LegalRow) => {
    const { error } = await lexSourceSave(supabase, {
      p_id: s.id,
      p_name: s.name,
      p_url: s.url,
      p_tier: s.tier,
      p_kind: s.kind,
      p_langs: langList(s.lang),
      p_cadence: s.cadence,
      p_active: !s.active,
      p_notes: s.notes,
    })
    if (error) flash(errMsg(error), false)
    else {
      flash(s.active ? 'Stopped watching' : 'Watching again')
      onChanged()
    }
  }
  return (
    <>
      <div
        style={{
          padding: '10px 16px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          Sites the engine checks on every run. Sources added here are always checked and never changed by the engine.
        </span>
        <Btn small onClick={() => setEdit(null)}>
          + ADD SOURCE
        </Btn>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <Th>SOURCE</Th>
              <Th>TIER</Th>
              <Th>CHECKED</Th>
              <Th>LANGUAGES</Th>
              <Th>LAST CHECK</Th>
              <Th>HEALTH</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {sources.map(s => (
              <tr key={s.id} style={{ opacity: s.active ? 1 : 0.5 }}>
                <Td>
                  <Link href={s.url}>{s.name}</Link>
                  {s.owner_added && (
                    <span style={{ marginInlineStart: 6 }}>
                      <Badge color={C.purple}>ADDED BY SUPER ADMIN</Badge>
                    </span>
                  )}
                  {s.notes && <div style={{ fontSize: 11, color: C.faint }}>{s.notes}</div>}
                </Td>
                <Td>
                  <Badge color={TIER_COLOR[s.tier]}>{s.tier}</Badge>
                </Td>
                <Td>{s.cadence}</Td>
                <Td>{langList(s.lang).join(' ')}</Td>
                <Td>{when(s.last_fetch_at)}</Td>
                <Td>
                  {!s.active ? (
                    <Badge>OFF</Badge>
                  ) : s.failures > 0 ? (
                    <Badge color={s.failures >= 3 ? C.red : C.amber}>{s.failures} FAILED</Badge>
                  ) : s.last_success_at ? (
                    <Badge color={C.green}>OK</Badge>
                  ) : (
                    <Badge>NOT YET</Badge>
                  )}
                </Td>
                <Td>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <Btn small variant="ghost" onClick={() => setEdit(s)}>
                      EDIT
                    </Btn>
                    <Btn small variant="ghost" onClick={() => toggle(s)}>
                      {s.active ? 'STOP' : 'WATCH'}
                    </Btn>
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit !== undefined && (
        <SourceDrawer
          supabase={supabase}
          flash={flash}
          src={edit}
          onClose={() => setEdit(undefined)}
          onSaved={onChanged}
        />
      )}
    </>
  )
}

type QueryProps = {
  x: LegalRow
  open: boolean
  setOpen: (open: boolean) => void
  save: (patch: Partial<LegalRow>) => void
}
function QueryRow({ x, open, setOpen, save }: QueryProps) {
  const [editText, setEditText] = useState('')
  return (
    <Row>
      <Badge>{String(x.lang).toUpperCase()}</Badge>
      {open ? (
        <span style={{ display: 'flex', gap: 6, flex: '1 1 300px' }}>
          <Input
            value={editText}
            onChange={e => setEditText(e.target.value)}
            dir="auto"
            style={{ flex: 1 }}
            onKeyDown={e => {
              if (e.key === 'Enter' && editText.trim()) save({ query: editText })
            }}
          />
          <Btn small disabled={!editText.trim()} onClick={() => save({ query: editText })}>
            SAVE
          </Btn>
          <Btn small variant="ghost" onClick={() => setOpen(false)}>
            CANCEL
          </Btn>
        </span>
      ) : (
        <span
          dir="auto"
          style={{
            color: x.retired ? C.faint : C.text,
            flex: '1 1 300px',
            textDecoration: x.retired ? 'line-through' : undefined,
          }}
        >
          {x.query}
          {typeof x.note === 'string' && x.note && <span style={{ color: C.faint }}> · {x.note}</span>}
        </span>
      )}
      {x.owner_added && <Badge color={C.purple}>ADDED BY SUPER ADMIN</Badge>}
      <span>
        {x.hits} hits / {x.tries} tries
      </span>
      {!open && (
        <Btn
          small
          variant="ghost"
          onClick={() => {
            setOpen(true)
            setEditText(x.query)
          }}
        >
          EDIT
        </Btn>
      )}
      <Btn small variant="ghost" onClick={() => save({ retired: !x.retired })}>
        {x.retired ? 'USE AGAIN' : 'STOP'}
      </Btn>
    </Row>
  )
}

export function QueriesEditor({
  supabase,
  flash,
  queries,
  onChanged,
}: {
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  queries: LegalRow[]
  onChanged: () => void
}) {
  const [q, setQ] = useState('')
  const [lang, setLang] = useState('ar')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [editId, setEditId] = useState<number | null>(null)
  const add = async () => {
    setBusy(true)
    const { error } = await lexQuerySave(supabase, {
      p_id: null,
      p_query: q,
      p_lang: lang,
      p_retired: false,
      p_note: note || null,
    })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('Query added — searched on the next run')
    // the next words may be there already
    setQ(now => (now === q ? '' : now))
    setNote(now => (now === note ? '' : now))
    onChanged()
  }
  const save = async (x: LegalRow, patch: Partial<LegalRow>) => {
    const { error } = await lexQuerySave(supabase, {
      p_id: x.id,
      p_query: patch.query ?? x.query,
      p_lang: String(x.lang),
      p_retired: patch.retired ?? x.retired,
      p_note: typeof x.note === 'string' ? x.note : null,
    })
    if (error) flash(errMsg(error), false)
    else {
      // STOP on one query leaves the words being typed in another one alone
      if (patch.query !== undefined) setEditId(open => (open === x.id ? null : open))
      onChanged()
    }
  }
  const isAr = (s: string) => /[؀-ۿ]/.test(s)
  return (
    <>
      <div
        style={{
          padding: '12px 16px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <span style={{ fontFamily: exo, fontSize: 13, color: C.sec }}>
          Words the engine searches the web with, in each language. Queries added here are always searched and never
          retired by the engine.
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Select value={lang} onChange={setLang} options={LANGS} style={{ width: 120 }} />
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            dir={isAr(q) || lang === 'ar' ? 'rtl' : 'ltr'}
            placeholder={
              lang === 'ar'
                ? 'مثال: قرار وزير المالية بشأن الإفراج المسبق'
                : lang === 'fr'
                  ? 'ex. Égypte dédouanement anticipé décret'
                  : 'e.g. Egypt pre-arrival clearance decree'
            }
            onKeyDown={e => {
              if (e.key === 'Enter' && q.trim() && !busy) add()
            }}
            style={{ flex: '2 1 280px' }}
          />
          <Input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Why (optional)"
            style={{ flex: '1 1 180px' }}
          />
          <Btn onClick={add} disabled={busy || !q.trim()}>
            + ADD QUERY
          </Btn>
        </div>
      </div>
      {queries.map(x => (
        <QueryRow
          key={x.id}
          x={x}
          open={editId === x.id}
          setOpen={on => setEditId(on ? x.id : null)}
          save={patch => save(x, patch)}
        />
      ))}
    </>
  )
}
