'use client'
import Link from '@/shared/lib/nav'
import { useCallback, useEffect, useState } from 'react'
import { rowsOf } from '@/shared/lib/answers'
import { Btn, C, Empty, errMsg, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Hint, nowrap, Table, Value } from '@/shared/ui/register'
import { customsWaiting } from '../data/customs'
import type { Customs } from '../hooks/useCustoms'
import { dt } from '../lib/customs'

type Row = {
  id: string
  ref: string
  module: 'FIN' | 'FOU'
  party: string | null
  pol: string | null
  pod: string | null
  eta: string | null
  ata: string | null
  declared: number
  released: number
}
const HEADS = [
  'SHIPMENT',
  'MODULE',
  'VENDOR / CUSTOMER',
  'POL · LOADING',
  'POD · DISCHARGE',
  'ETA',
  'ATA',
  'DECLARATIONS',
  'RELEASED',
  '',
]

/** The tab TO DECLARE: the foreign shipments that STEP 4 gave to customs and whose goods are not all declared (docs/adr/0073, 0090) */
export function ToDeclareTab({ m }: { m: Customs }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const { data, error } = await customsWaiting(m.supabase)
    setWhy(error ? errMsg(error) : '')
    if (!error) setRows(rowsOf<Row>(data))
  }, [m.supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!rows) return <Waiting why={why} again={load} />
  return (
    <>
      <Hint>
        FIN comes here when STEP 4 is finished, FOU when the goods are ready to be cleared for export. A shipment stays
        on this list until all its goods are in a declaration.
      </Hint>
      {rows.length ? (
        <Table heads={HEADS} list="customs-to-declare">
          {rows.map(r => (
            <tr key={r.id}>
              <Td style={nowrap}>
                <Link href={`/shipments/${r.id}`} style={{ color: C.blue }}>
                  <Value>{r.ref}</Value>
                </Link>
              </Td>
              {[r.module, r.party, r.pol, r.pod, dt(r.eta), dt(r.ata), r.declared, r.released].map((v, i) => (
                <Td key={HEADS[i + 1]}>
                  <Value>{v || (v === 0 ? 0 : '—')}</Value>
                </Td>
              ))}
              <Td>
                <Btn small onClick={() => m.startFor(r.id)}>
                  {r.module === 'FOU' ? 'START THE ECD' : 'START THE ICD'}
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>NO SHIPMENT WAITS FOR A DECLARATION</Empty>
      )}
    </>
  )
}
