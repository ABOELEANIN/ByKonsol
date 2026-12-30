'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { PlusBox } from '@/shared/ui/Collapse'
import { Empty, PageHeader, Panel } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { shipmentNext } from '../data/pages'
import { warehouseHome } from '../data/warehouse'
import { HOME_TABS, tabOf, type HomeTab, type Warehouse, type WarehouseHome, type WarehouseRow } from '../lib/next'
import { Expected, Moment, Shown } from './detail/fields'
import { font } from './detail/look'
import { WarehouseWork } from './detail/WarehouseWork'
import { StatusTabs } from './list/StatusTabs'

type Answer = PromiseLike<{ data: unknown; error: { message: string } | null }>
/** What the database answered, or why it did not; read once, and again when asked */
function useRead<T>(ask: () => Answer) {
  const [data, setData] = useState<T | null>(null)
  const [why, setWhy] = useState('')
  const load = useCallback(async () => {
    const got = await ask()
    setWhy(got.error ? errorText(got.error) : '')
    if (!got.error) setData(got.data as T)
  }, [ask])
  useEffect(() => {
    load()
  }, [load])
  return { data, why, load }
}

function Work({ id, onDone }: { id: string; onDone: () => void }) {
  const ask = useCallback(() => shipmentNext(createClient(), id), [id])
  const { data, why, load } = useRead<Warehouse>(ask)
  if (!data) return <Waiting why={why} again={load} />
  return (
    <div style={{ padding: '4px 20px 20px' }}>
      <WarehouseWork id={id} first={data} onDone={onDone} />
    </div>
  )
}

const head: React.CSSProperties = {
  ...{ width: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 16px', padding: '14px 20px' },
  ...{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'start', color: 'var(--byk-text)' },
  ...{ fontFamily: font, fontSize: 14 },
}
function Row({ r, open, press, onDone }: { r: WarehouseRow; open: boolean; press: () => void; onDone: () => void }) {
  return (
    <div style={{ borderTop: '1px solid var(--byk-border)' }}>
      <button type="button" aria-expanded={open} onClick={press} style={head}>
        <PlusBox open={open} />
        <strong translate="no">{r.ref}</strong>
        <span translate="no" style={{ color: 'var(--byk-sub)' }}>
          {r.module}
        </span>
        <Shown value={r.equipment ?? ''} />
        <Shown value={r.party ?? ''} />
        <span style={{ marginInlineStart: 'auto' }}>
          {r.at ? <Moment at={r.at} /> : <Expected kind={r.kind} at={r.expected} />}
        </span>
      </button>
      {open && <Work id={r.id} onDone={onDone} />}
    </div>
  )
}

const ask = () => warehouseHome(createClient())
/** WAREHOUSE: the shipments whose STEP 5 is there, LIN to unload and LOU to load, and what is done */
export default function WarehouseClient({ companyName }: { companyName: string }) {
  const { data, why, load } = useRead<WarehouseHome>(ask)
  const [tab, setTab] = useState<HomeTab>('UNLOAD')
  const [open, setOpen] = useState<string | null>(null)
  const of = (t: HomeTab) => data?.rows.filter(r => tabOf(r) === t) ?? []
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={companyName.toUpperCase()}
        title="WAREHOUSE"
        sub="STEP 5 OF LOCAL SHIPMENTS: LIN IS UNLOADED, LOU IS LOADED"
      />
      {data ? (
        <>
          <StatusTabs
            at={tab}
            go={t => {
              setTab(t as HomeTab)
              setOpen(null)
            }}
            tabs={Object.entries(HOME_TABS).map(([key, label]) => ({
              ...{ key, label, n: of(key as HomeTab).length, late: 0 },
            }))}
          />
          <Panel>
            {of(tab).map(r => (
              <Row
                key={r.id}
                r={r}
                open={open === r.id}
                press={() => setOpen(open === r.id ? null : r.id)}
                onDone={load}
              />
            ))}
            {!of(tab).length && <Empty>NOTHING HERE NOW</Empty>}
          </Panel>
        </>
      ) : (
        <Panel>
          <Waiting why={why} again={load} />
        </Panel>
      )}
    </div>
  )
}
