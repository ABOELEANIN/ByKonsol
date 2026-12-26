'use client'
import { useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, C, Drawer, Field, Input, TextArea, errMsg, exo, mono } from '@/shared/ui/kit'
import { learnLegalAdd } from '../../../data/platform'
import { tagsOf, toggled, type Dash } from '../../../lib/aiManager'
import { press } from '@/shared/ui/press'

const chip = (on: boolean) =>
  ({
    fontFamily: mono,
    fontSize: 12,
    padding: '4px 9px',
    borderRadius: 4,
    cursor: 'pointer',
    border: `1px solid ${on ? C.blue : C.border}`,
    background: on ? 'rgba(18,154,241,0.12)' : 'transparent',
    color: on ? C.blue : C.sec,
  }) as const

function Chips({
  title,
  choices,
  picked,
  onChange,
}: {
  title: string
  choices: { id: string; name: string }[]
  picked: string[]
  onChange: (v: string[]) => void
}) {
  return (
    <div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em', marginBottom: 6 }}>
        {title}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {choices.map(c => (
          <span
            key={c.id}
            {...press(() => onChange(toggled(picked, c.id)))}
            aria-pressed={picked.includes(c.id)}
            style={chip(picked.includes(c.id))}
          >
            {c.name}
          </span>
        ))}
      </div>
    </div>
  )
}

/** The window that logs a new law or circular */
export function LegalDrawer({
  d,
  onClose,
  onSaved,
}: {
  d: Dash
  onClose: () => void
  onSaved: (flagged: number) => void
}) {
  const supabase = useMemo(() => createClient(), [])
  const [f, setF] = useState({
    title: '',
    authority: '',
    reference: '',
    issued: '',
    effective: '',
    summary: '',
    tags: '',
  })
  const [mods, setMods] = useState<string[]>([])
  const [cos, setCos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async () => {
    setBusy(true)
    setErr('')
    const { data, error } = await learnLegalAdd(supabase, {
      p_title: f.title,
      p_authority: f.authority,
      p_reference: f.reference,
      p_issued: f.issued || null,
      p_effective: f.effective || null,
      p_summary: f.summary,
      p_modules: mods,
      p_companies: cos,
      p_tags: tagsOf(f.tags),
    })
    setBusy(false)
    if (error) setErr(errMsg(error))
    else onSaved(data?.flagged || 0)
  }
  return (
    <Drawer
      open
      onClose={onClose}
      kicker="LEGAL & REGULATORY"
      title="Log a new update"
      width={560}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            CANCEL
          </Btn>
          <Btn onClick={save} disabled={!f.title.trim() || busy}>
            {busy ? 'SAVING…' : 'LOG & FLAG SHIPMENTS'}
          </Btn>
        </>
      }
    >
      <Field label="TITLE" required>
        <Input
          value={f.title}
          onChange={e => setF({ ...f, title: e.target.value })}
          placeholder="CBE circular on import documentary collections"
        />
      </Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Field label="AUTHORITY">
          <Input
            value={f.authority}
            onChange={e => setF({ ...f, authority: e.target.value })}
            placeholder="CBE, Customs Authority, Ministry…"
          />
        </Field>
        <Field label="REFERENCE">
          <Input
            value={f.reference}
            onChange={e => setF({ ...f, reference: e.target.value })}
            placeholder="Decree / circular number"
          />
        </Field>
        <Field label="ISSUED ON">
          <Input type="date" value={f.issued} onChange={e => setF({ ...f, issued: e.target.value })} />
        </Field>
        <Field label="EFFECTIVE FROM">
          <Input type="date" value={f.effective} onChange={e => setF({ ...f, effective: e.target.value })} />
        </Field>
      </div>
      <Field label="WHAT CHANGES">
        <TextArea
          value={f.summary}
          onChange={e => setF({ ...f, summary: e.target.value })}
          rows={4}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '9px 12px',
            color: C.text,
            fontFamily: exo,
            fontSize: 14,
          }}
        />
      </Field>
      <Field label="RULE TAGS (COMMA SEPARATED)">
        <Input
          value={f.tags}
          onChange={e => setF({ ...f, tags: e.target.value })}
          placeholder="ACI, form 4, drawback"
        />
      </Field>
      <Chips
        title="MODULES AFFECTED (NONE = ALL)"
        choices={d.modules.map(m => ({ id: m, name: m }))}
        picked={mods}
        onChange={setMods}
      />
      <Chips
        title="ORGANIZATIONS AFFECTED (NONE = ALL PORTAL CUSTOMERS)"
        choices={d.customer_companies}
        picked={cos}
        onChange={setCos}
      />
      <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
        Saving flags every open shipment that matches, so you can review them one by one. Customers are not notified.
      </div>
      {err && <div style={{ fontFamily: exo, fontSize: 13, color: C.red }}>{err}</div>}
    </Drawer>
  )
}
