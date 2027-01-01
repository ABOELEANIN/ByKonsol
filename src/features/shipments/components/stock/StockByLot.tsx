'use client'
import { useCallback, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn, Empty, Panel } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { stockHome } from '../../data/warehouse'
import type { Stock } from '../../lib/stock'
import { useRead } from '../../hooks/useRead'
import { box } from '../detail/fields'
import { LotCard } from './LotCard'
import { OpeningStock } from './OpeningStock'

/** The tab STOCK: every lot that is there, what is usable, in quarantine and loaded, and the opening stock */
export function StockByLot() {
  const [typed, setTyped] = useState('')
  const [words, setWords] = useState('')
  const [adds, setAdds] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const ask = useCallback(() => stockHome(createClient(), words), [words])
  const { data, why, load } = useRead<Stock>(ask)
  if (!data)
    return (
      <Panel>
        <Waiting why={why} again={load} />
      </Panel>
    )
  return (
    <Panel>
      <form
        style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: 20 }}
        onSubmit={e => {
          e.preventDefault()
          setWords(typed.trim())
        }}
      >
        <input
          aria-label="Goods or lot number"
          placeholder="Goods or lot number"
          style={{ ...box, width: 'auto', flex: '1 1 220px' }}
          value={typed}
          onChange={e => setTyped(e.target.value)}
        />
        <Btn type="submit">SEARCH</Btn>
        {data.may && !adds && (
          <Btn variant="ghost" onClick={() => setAdds(true)}>
            + OPENING STOCK
          </Btn>
        )}
      </form>
      {adds && (
        <OpeningStock
          sites={data.sites}
          stop={() => setAdds(false)}
          done={() => {
            setAdds(false)
            load()
          }}
        />
      )}
      {data.lots.map(l => {
        const key = `${l.item}|${l.lot}`
        return (
          <LotCard
            key={`${key}|${l.entries.length}`}
            l={l}
            s={data}
            open={open === key}
            press={() => setOpen(open === key ? null : key)}
            reload={load}
          />
        )
      })}
      {!data.lots.length && <Empty>NOTHING IN STOCK YET</Empty>}
    </Panel>
  )
}
