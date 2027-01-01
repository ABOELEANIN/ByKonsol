'use client'
// STEP 5 of an import or export in an organization without the Customs module: the Logistics team enters the day of the release, the
// reference of the customs broker and its paper (docs/adr/0082).
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { fromBox, toBox } from '@/shared/lib/when'
import { Btn } from '@/shared/ui/kit'
import { draftUrl, putReleasePaper, saveRelease } from '../../data/shipments'
import type { AtCustoms, Release } from '../../lib/next'
import { useChange } from './bookingPapers'
import { box, Field, grid, Moment, Shown } from './fields'
import { Wrong } from './journeyParts'

function View({ r, change }: { r: Release; change?: () => void }) {
  const [why, setWhy] = useState('')
  const open = async () => {
    const { data, error } = await draftUrl(createClient(), r.path ?? '')
    if (error) return setWhy(errorText(error))
    window.open(data.signedUrl, '_blank', 'noopener')
  }
  return (
    <>
      <div className="byk-kpi" style={grid}>
        <Field shown label="RELEASED BY CUSTOMS">
          <Moment at={r.at} />
        </Field>
        <Field shown label="REFERENCE OF THE CUSTOMS BROKER">
          <Shown value={r.reference ?? ''} />
        </Field>
        {r.path && (
          <Field shown label="PAPER">
            <Btn small variant="ghost" onClick={open}>
              <span translate="no">{r.paper}</span>
            </Btn>
          </Field>
        )}
        {r.note && (
          <Field shown label="NOTE">
            <Shown words value={r.note} />
          </Field>
        )}
        {r.by && (
          <Field shown label="ENTERED BY">
            <Shown value={r.by} />
          </Field>
        )}
      </div>
      <Wrong text={why} />
      {change && (
        <div style={{ marginTop: 14 }}>
          <Btn small variant="ghost" onClick={change}>
            CORRECT IT
          </Btn>
        </div>
      )}
    </>
  )
}

function Boxes({ id, r, done }: { id: string; r: Release; done: () => void }) {
  const [at, setAt] = useState(toBox(r.at ? new Date(r.at) : new Date()))
  const [reference, setReference] = useState(r.reference ?? '')
  const [note, setNote] = useState(r.note ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [refused, setRefused] = useState('')
  const c = useChange(done)
  const save = async () => {
    setRefused('')
    const paper = file && (await putReleasePaper(createClient(), r.folder, id, file))
    if (paper?.error) return setRefused(errorText(paper.error))
    const p = { at: fromBox(at), reference, note, ...(paper && file && { path: paper.path, name: file.name }) }
    await c.run(saveRelease(createClient(), { p_shipment: id, p }))
  }
  return (
    <>
      <div style={grid}>
        <Field label="RELEASED BY CUSTOMS *">
          <input type="datetime-local" style={box} value={at} onChange={e => setAt(e.target.value)} />
        </Field>
        <Field label="REFERENCE OF THE CUSTOMS BROKER *">
          <input maxLength={100} style={box} value={reference} onChange={e => setReference(e.target.value)} />
        </Field>
        <Field label="PAPER">
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx"
            style={box}
            onChange={e => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        <Field label="NOTE">
          <input maxLength={2000} style={box} value={note} onChange={e => setNote(e.target.value)} />
        </Field>
      </div>
      <Wrong text={refused || c.why} />
      <div style={{ marginTop: 14 }}>
        <Btn small disabled={c.busy || !at || !reference.trim()} onClick={() => void save()}>
          SAVE
        </Btn>
      </div>
    </>
  )
}

export function ReleaseForm({ id, r, state }: { id: string; r: Release; state: AtCustoms['state'] }) {
  const router = useRouter()
  const [again, setAgain] = useState(false)
  if (r.may && (again || state === 'OPEN'))
    return (
      <Boxes
        {...{ id, r }}
        done={() => {
          setAgain(false)
          router.refresh()
        }}
      />
    )
  return state === 'DONE' ? <View r={r} change={r.may ? () => setAgain(true) : undefined} /> : null
}
