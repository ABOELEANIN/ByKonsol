'use client'
import { useState } from 'react'
import { Badge, C, Empty, PageHeader, Select, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint } from '@/shared/ui/register'
import { useTransit, type TransitWork } from '../hooks/useTransit'
import { counted, shown, STATES, type Home } from '../lib/transit'
import { TransitRow } from './TransitRow'
import { Windows } from './Windows'

function List({ m, h }: { m: TransitWork; h: Home }) {
  const [state, setState] = useState('')
  const { way, late } = counted(h.transits)
  const rows = shown(h.transits, state)
  return (
    <Card
      title="TRANSITS"
      right={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Badge color={C.blue}>{`On the way: ${way}`}</Badge>
          <Badge color={late ? C.red : C.green}>{`Late: ${late}`}</Badge>
          <Select
            aria-label="Status"
            value={state}
            onChange={setState}
            placeholder="All"
            options={Object.entries(STATES).map(([value, label]) => ({ value, label }))}
          />
        </div>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          Every customs file with a transit route stands here by itself. Enter the two customs offices, the approved
          road and the expected arrival. Departure and arrival come from the customs file.
        </Hint>
      </div>
      {rows.length ? rows.map(t => <TransitRow key={t.file_id} {...{ t, m, h }} />) : <Empty>No transit here.</Empty>}
    </Card>
  )
}

/** TRANSIT: goods that travel under customs control from one customs office to another */
export function TransitClient() {
  const { flash, node } = useToast()
  const m = useTransit(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCUSTOMS"
        title="TRANSIT"
        sub="Goods that travel under customs control from one customs office to another: what is on the way, and what should have arrived."
      />
      {m.home ? (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <List m={m} h={m.home} />
          <Windows m={m} />
        </>
      ) : (
        <Waiting why={m.why} again={m.load} />
      )}
      {node}
    </div>
  )
}
