'use client'
import type { CustodyM } from './useCustody'
import { Badge, Btn, C, PageHeader, Panel, exo, mono } from '@/shared/ui/kit'
import { Row, LEVEL_COLOR, LEVEL_LABEL, qty, dt, today, nameOf } from './custody-shared'
import { monoTd } from './custody-tables'

export default function CustodyTop({ m }: { m: CustodyM }) {
  const { companyName, flash, tab, setSite, setLot, canEdit, custodySites, alerts } = m
  return (
    <>
      <PageHeader
        kicker={(companyName || '').toUpperCase()}
        title="CUSTODY & DUTY RECOVERY"
        sub="IMPORTED MATERIAL UNDER CUSTOMS CUSTODY, LOSS RULES AND EXPORT CONSUMPTION"
        right={
          tab === 'CUS' && canEdit ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn variant="ghost" onClick={() => setSite({ customs_regime: 'TEMPORARY_ADMISSION', _new: true })}>
                + NEW SITE
              </Btn>
              <Btn
                onClick={() => {
                  if (!custodySites.length) {
                    flash('Add a customs site first', false)
                    return
                  }
                  setLot({
                    site_code: custodySites[0].site_code,
                    received_on: today(),
                    origin_basis: 'SUPPLIER_DECLARATION',
                  })
                }}
              >
                + NEW IMPORTED LOT
              </Btn>
            </div>
          ) : undefined
        }
      />

      {alerts.length > 0 && (
        <Panel>
          <div style={{ padding: 12 }}>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 8 }}>DEADLINE ALERTS</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {alerts.map((a: Row, i: number) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    gap: 10,
                    alignItems: 'center',
                    fontFamily: exo,
                    fontSize: 13,
                    color: C.text,
                  }}
                >
                  <Badge color={LEVEL_COLOR[a.level ?? '']}>{LEVEL_LABEL[a.level ?? '']}</Badge>
                  <span style={monoTd}>
                    {a.item_code} / {a.lot_no}
                  </span>
                  <span>{nameOf(a)}</span>
                  <span style={{ marginLeft: 'auto', ...monoTd }}>
                    {qty(a.balance_qty)} {a.uom} · {dt(a.deadline)} · {a.scheme_code}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      )}
    </>
  )
}
