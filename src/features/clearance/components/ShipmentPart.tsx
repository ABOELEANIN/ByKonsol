import Link from '@/shared/lib/nav'
import { useEffect, useState } from 'react'
import { Facts } from '@/features/development/parts'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { dayText } from '@/shared/lib/when'
import { C, Empty, errMsg, Td } from '@/shared/ui/kit'
import { Card, Hint, num, Table, Word } from '@/shared/ui/register'
import { fileShipment } from '../data/files'
import type { Opened } from '../hooks/useFiles'
import { groupsOf, type FromShipment } from '../lib/shipment'
import { Plain } from './parts'

const inside: React.CSSProperties = { padding: '12px 14px', display: 'grid', gap: 12 }

function Lists({ s }: { s: FromShipment }) {
  return (
    <>
      <Table heads={['INVOICE', 'DAY', 'VALUE']}>
        {s.invoices.map(i => (
          <tr key={i.no}>
            <Plain>{i.no}</Plain>
            <Plain>{i.on}</Plain>
            <Td style={num}>{`${i.value ?? '—'} ${i.currency ?? ''}`}</Td>
          </tr>
        ))}
      </Table>
      <Table heads={['CONTAINER', 'SIZE', 'SEAL', 'GROSS KG']}>
        {(s.units ?? []).map((u, i) => (
          <tr key={u.container_no ?? i}>
            <Plain>{u.container_no}</Plain>
            <Plain>{u.size}</Plain>
            <Plain>{u.seal_no}</Plain>
            <Td style={num}>{u.gross_kg ?? '—'}</Td>
          </tr>
        ))}
      </Table>
      {s.documents.length > 0 && (
        <Table heads={['DOCUMENT OF THE SHIPMENT', 'STATUS', 'DAY']}>
          {s.documents.map(d => (
            <tr key={`${d.name} ${d.at}`}>
              <Plain>{d.name}</Plain>
              <Td>
                <Word>{d.state}</Word>
              </Td>
              <Plain>{dayText(d.at)}</Plain>
            </tr>
          ))}
        </Table>
      )}
    </>
  )
}

/** What Logistics recorded, as it is now. Customs types nothing of it again, and sends back what is wrong. */
export function ShipmentPart({ m }: { m: Opened }) {
  const [s, setS] = useState<FromShipment | null>(null)
  const [why, setWhy] = useState('')
  const file = m.file.file.id
  useEffect(() => {
    let live = true
    void fileShipment(createClient(), file).then(({ data, error }) => {
      if (!live) return
      setWhy(error ? errMsg(error) : '')
      setS(recordOf<FromShipment>(data))
    })
    return () => void (live = false)
  }, [file])
  if (why) return <Empty>{why}</Empty>
  if (!s) return null
  return (
    <Card title="FROM THE SHIPMENT">
      <div style={inside}>
        <Hint>
          These data come from the shipment and show it as it is now. What is wrong is sent back under CHECKED BY
          CUSTOMS, and Logistics corrects it on the shipment.
        </Hint>
        {groupsOf(s).map(([title, facts]) => (
          <section key={title}>
            <h3 style={{ color: C.text, fontSize: 12, fontWeight: 700, margin: 0 }}>{title}</h3>
            <Facts facts={facts} />
          </section>
        ))}
        <Lists s={s} />
        <Link href={`/shipments/${s.shipment}`} style={{ color: C.blue, fontSize: 13, fontWeight: 600 }}>
          OPEN THE SHIPMENT
        </Link>
      </div>
    </Card>
  )
}
