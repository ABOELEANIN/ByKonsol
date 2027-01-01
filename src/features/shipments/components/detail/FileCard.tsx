'use client'
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Badge, Btn, C, Input } from '@/shared/ui/kit'
import { Typed, Value, Word } from '@/shared/ui/register'
import { closeShipmentFile } from '../../data/shipments'
import { CUSTOMS_WATCHES, FILE_EVENT, FILE_OPEN, type ShipmentFile } from '../../lib/shipmentFile'
import { font } from './look'

function Watched({ file }: { file: ShipmentFile }) {
  if (!file.customs?.length) return null
  return (
    <div>
      <Word>Customs still watches this. It does not keep the file of the shipment open.</Word>
      <ul style={{ margin: 0, paddingInlineStart: 18 }}>
        {file.customs.map(o => (
          <li key={o.code}>
            <Word>{CUSTOMS_WATCHES[o.code]}</Word> <Value>{`(${o.n}): ${o.what}`}</Value>
          </li>
        ))}
      </ul>
    </div>
  )
}

function StillOpen({ file }: { file: ShipmentFile }) {
  if (file.closed) return null
  if (!file.open.length) return <Word>Nothing is open. The file can be closed.</Word>
  return (
    <ul style={{ margin: 0, paddingInlineStart: 18 }}>
      {file.open.map(o => (
        <li key={o.code}>
          <Word>{FILE_OPEN[o.code]}</Word> <Value>{`(${o.n}): ${o.what}`}</Value>
        </li>
      ))}
    </ul>
  )
}

/** Closing asks for nothing, opening again for a reason */
const isReady = (file: ShipmentFile, note: string) => (file.closed ? !!note.trim() : !file.open.length)

function History({ file }: { file: ShipmentFile }) {
  return file.events.map(e => (
    <div key={e.id} style={{ color: C.faint, fontSize: 12 }}>
      <Value>{e.day}</Value> · <Word>{FILE_EVENT[e.action]}</Word>{' '}
      <Typed>{[e.by, e.note].filter(Boolean).join(' · ')}</Typed>
    </div>
  ))
}

/** What keeps the file of a shipment open, and the button that closes it. For managers and people whose work role opens it. */
export default function FileCard({
  shipmentId,
  file,
  mayClose,
}: {
  shipmentId: string
  file: ShipmentFile | null
  mayClose: boolean
}) {
  const router = useRouter()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  if (!file) return null

  async function send(close: boolean) {
    setBusy(true)
    const { error } = await closeShipmentFile(createClient(), {
      ...{ p_shipment: shipmentId, p_close: close, p_note: note },
    })
    setBusy(false)
    setWhy(error ? errorText(error) : '')
    if (error) return
    setNote('')
    router.refresh()
  }
  return (
    <CollapseCard
      id="shipment-file"
      style={{ borderInlineStart: '3px solid #0EA5E9', padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 14 }}
      header={
        <div
          style={{ display: 'flex', gap: 10, alignItems: 'center', fontFamily: font, fontWeight: 700, fontSize: 13 }}
        >
          <Word>FILE OF THE SHIPMENT</Word>
          <Badge color={file.closed ? C.green : C.orange}>{file.closed ? 'Closed' : 'Open'}</Badge>
        </div>
      }
    >
      <div style={{ fontFamily: font, fontSize: 13, color: C.sec, display: 'grid', gap: 10 }}>
        <StillOpen file={file} />
        <Watched file={file} />
        {mayClose && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <Input
              aria-label={file.closed ? 'Reason' : 'Note'}
              placeholder={file.closed ? 'Reason' : 'Note'}
              style={{ maxWidth: 320 }}
              value={note}
              maxLength={1000}
              onChange={e => setNote(e.target.value)}
            />
            <Btn disabled={busy || !isReady(file, note)} onClick={() => send(!file.closed)}>
              {file.closed ? 'OPEN AGAIN' : 'CLOSE THE FILE'}
            </Btn>
          </div>
        )}
        {why && (
          <div role="alert" style={{ color: C.red }}>
            {why}
          </div>
        )}
        <History file={file} />
      </div>
    </CollapseCard>
  )
}
