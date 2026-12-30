import { todayIso } from '@/shared/lib/format'
import { itemDisplayName } from '@/shared/lib/itemName'
import { amountOf, basisName, scopeOf } from '@/shared/lib/priceScope'
import { Badge, Btn, C, Td, Th } from '@/shared/ui/kit'
import type { Contracts } from '../hooks/useContracts'
import { LevelText } from './Levels'
import {
  byService,
  isOver,
  labelIn,
  PARTY,
  serviceName,
  SIZE,
  toForm,
  type Contract,
  type ContractPrice,
  type Line,
} from '../lib/contract'

const Word = ({ children }: { children: string }) => <span>{children}</span>
const Value = ({ children }: { children: React.ReactNode }) => <span translate="no">{children}</span>

/** One line in words: service, port, size, free days and the price from each day on */
function LineText({ l, c }: { l: Line; c: Contract }) {
  return (
    <div style={{ padding: '2px 0' }}>
      <b>
        <Word>{serviceName(l.svc, c)}</Word>
      </b>{' '}
      · {l.port ? <Value>{l.port}</Value> : <Word>Every port</Word>} ·{' '}
      <Word>{l.size ? labelIn(SIZE, l.size) : 'Every size'}</Word> · <Word>Free days</Word> <Value>{l.free}</Value>
      {l.steps.map(s => (
        <span key={s.from}>
          {' · '}
          <Word>From day</Word> <Value>{`${s.from}: ${s.price} ${c.currency}`}</Value>
        </span>
      ))}
    </div>
  )
}

/** One service with its prices: the amount, what it counts, and the mode, truck, country or product it is for */
function PricesText({ prices, currency }: { prices: ContractPrice[]; currency: string }) {
  return byService(prices).map(({ charge, prices: list }) => (
    <div key={charge} style={{ padding: '2px 0' }}>
      <b>
        <Value>{itemDisplayName({ description: list[0].service ?? list[0].name, names: list[0].names })}</Value>
      </b>
      {list.map((p, i) => (
        <div key={i}>
          <Value>{amountOf({ ...p, currency })}</Value> <Word>{basisName(p.basis)}</Word> <Value>{scopeOf(p)}</Value>
          {p.free !== null && (
            <span>
              {' · '}
              <Word>Free days</Word> <Value>{p.free}</Value>
            </span>
          )}
        </div>
      ))}
    </div>
  ))
}

/** What the services cost now, and since when other prices counted */
function Costs({ c }: { c: Contract }) {
  return (
    <>
      <PricesText prices={c.prices ?? []} currency={c.currency} />
      {c.lines.map(l => (
        <LineText key={`${l.svc}${l.port}${l.size}`} l={l} c={c} />
      ))}
      {c.versions?.map(v => (
        <div key={v.until} style={{ color: C.faint, fontSize: 12 }}>
          <Word>Other prices before</Word> <Value>{`${v.from ?? c.valid_from} – ${v.until}`}</Value>
        </div>
      ))}
    </>
  )
}

function DocumentCell({ c, m, own }: { c: Contract; m: Contracts; own: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      {c.doc_path && own && (
        <Btn small variant="ghost" onClick={() => m.open(c)}>
          <Value>{c.doc_name}</Value>
        </Btn>
      )}
      {own && c.may_change && (
        <label style={{ color: C.blue, fontSize: 12, cursor: 'pointer' }}>
          {c.doc_path ? 'REPLACE' : 'UPLOAD'}
          <input
            type="file"
            aria-label="Signed document"
            disabled={m.busy}
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
            onChange={e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) m.upload(c, file)
            }}
          />
        </label>
      )}
    </div>
  )
}

function Row({ c, m, tenantId }: { c: Contract; m: Contracts; tenantId: string }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{c.party_name}</Value>
        <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          <Badge>{labelIn(PARTY, c.party_kind)}</Badge>
          {c.tenant_id && c.is_tariff && <Badge color={C.purple}>Tariff</Badge>}
          {!c.tenant_id && <Badge color={C.purple}>Published tariff</Badge>}
          {c.is_standard && (
            <Badge color={C.green}>
              {c.standard_for === 'EXPORT' ? 'Standard for every FCL export' : 'Standard for every FCL import'}
            </Badge>
          )}
          {isOver(c, todayIso()) && <Badge color={C.red}>Expired</Badge>}
        </div>
      </Td>
      <Td>
        <Value>{c.contract_no || '—'}</Value>
      </Td>
      <Td style={{ whiteSpace: 'nowrap' }}>
        <Value>
          {c.valid_from} – {c.valid_to || '…'}
        </Value>
      </Td>
      <Td>
        <Costs c={c} />
      </Td>
      <Td>
        {c.levels?.map(v => (
          <LevelText key={v.measure} v={v} />
        ))}
      </Td>
      <Td>
        <DocumentCell c={c} m={m} own={c.tenant_id === tenantId} />
      </Td>
      <Td>
        {c.may_change && (
          <Btn small variant="ghost" onClick={() => m.setForm(toForm(c))}>
            EDIT
          </Btn>
        )}
      </Td>
    </tr>
  )
}

export function ContractsTable({ m, tenantId }: { m: Contracts; tenantId: string }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <Th>WITH</Th>
            <Th>CONTRACT NUMBER</Th>
            <Th>VALID</Th>
            <Th>SERVICES AND PRICES</Th>
            <Th>SERVICE LEVELS</Th>
            <Th>SIGNED DOCUMENT</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {m.list?.map(c => (
            <Row key={c.id} c={c} m={m} tenantId={tenantId} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
