'use client'
import type { DetailsM } from './useDetailsTab'
import { Btn, C, Field, Input, Select, Td, Th, exo, mono } from '@/shared/ui/kit'
import { todayIso } from '@/shared/lib/format'
import {
  asRow,
  type Any,
  s,
  lab,
  fmt,
  BILLING,
  BILLING_LABEL,
  DUR_UNITS,
  PERIODS,
  opt,
  grid,
  Section,
  Check,
  Search,
} from './shared'
import { FilesSection } from './DetailsTabParts'

export default function DetailsMore({ m }: { m: DetailsM }) {
  const { meta, supabase, tenant, flash, code, d, sv, setSv, cust, setCust, subs, setSubs, w, load, i, svcOpts } = m
  if (!d) return null
  return (
    <>
      <Section
        title="SERVICE"
        sub="GOODS_SERVICES.GOODS_SERVICES_SERVICE"
        right={
          <Check
            label="USE"
            checked={!!sv}
            disabled={!w}
            onChange={v => setSv(v ? ({ billing_basis: 'FIXED', is_subscription: false } as Any) : null)}
          />
        }
      >
        {!sv ? (
          <div style={lab}>NOT USED FOR THIS GOODS/SERVICE</div>
        ) : (
          <div style={grid(4)}>
            <Field label="SERVICE CODE (MASTER DATA)">
              <Select
                value={sv.svc_row_key ? `${s(sv.svc_tenant_id)}|${s(sv.svc_row_key)}` : ''}
                style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={(v: string) => {
                  const [t, r] = v ? v.split('|') : ['', '']
                  setSv(x => ({ ...x, svc_tenant_id: t, svc_row_key: r }) as Any)
                }}
                options={svcOpts}
              />
            </Field>
            <Field label="BILLING BASIS">
              <Select
                value={s(sv.billing_basis) || 'FIXED'}
                style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={(v: string) => setSv(x => ({ ...x, billing_basis: v }) as Any)}
                options={opt(BILLING, BILLING_LABEL)}
              />
            </Field>
            <Field label="DEFAULT DURATION">
              <Input
                type="number"
                value={s(sv.default_duration)}
                disabled={!w}
                onChange={e =>
                  setSv(
                    x =>
                      ({
                        ...x,
                        default_duration: e.target.value,
                        duration_unit: e.target.value ? x?.duration_unit || 'HOUR' : '',
                      }) as Any,
                  )
                }
              />
            </Field>
            <Field label="DURATION UNIT">
              <Select
                value={s(sv.duration_unit)}
                style={!w || !sv.default_duration ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={(v: string) => setSv(x => ({ ...x, duration_unit: v }) as Any)}
                options={[{ value: '', label: '—' }, ...opt(DUR_UNITS)]}
              />
            </Field>
            <Field label="BILLING PERIOD">
              <Select
                value={s(sv.billing_period)}
                style={!w || !sv.is_subscription ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                onChange={(v: string) => setSv(x => ({ ...x, billing_period: v }) as Any)}
                options={[{ value: '', label: '—' }, ...opt(PERIODS)]}
              />
            </Field>
            <Field label="REVENUE ACCOUNT">
              <Input
                value={s(sv.revenue_account)}
                disabled={!w}
                onChange={e => setSv(x => ({ ...x, revenue_account: e.target.value }) as Any)}
              />
            </Field>
            <Field label="EXPENSE ACCOUNT">
              <Input
                value={s(sv.expense_account)}
                disabled={!w}
                onChange={e => setSv(x => ({ ...x, expense_account: e.target.value }) as Any)}
              />
            </Field>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <Check
                label="SUBSCRIPTION (BILLED EVERY PERIOD)"
                checked={!!sv.is_subscription}
                disabled={!w}
                onChange={v =>
                  setSv(
                    x => ({ ...x, is_subscription: v, billing_period: v ? x?.billing_period || 'MONTH' : '' }) as Any,
                  )
                }
              />
            </div>
          </div>
        )}
      </Section>

      <Section
        title="CUSTOMER GOODS/SERVICE CODES"
        sub="GOODS_SERVICES.GOODS_SERVICES_CUSTOMER"
        right={
          w && (
            <Btn
              small
              onClick={() => setCust(c => [...c, { partner_uid: '', name: '', code: '', description: '' } as Any])}
            >
              + ADD
            </Btn>
          )
        }
      >
        {cust.length === 0 ? (
          <div style={lab}>NONE</div>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>CUSTOMER</Th>
                <Th>THEIR GOODS/SERVICE CODE</Th>
                <Th>THEIR DESCRIPTION</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {cust.map((c, k) => (
                <tr key={k}>
                  <Td style={{ width: 320 }}>
                    <Search
                      rpc="fn_itemx_partner_search"
                      supabase={supabase}
                      tenant={tenant}
                      value={c.name || c.partner_uid}
                      disabled={!w}
                      onPick={h =>
                        setCust(xs => xs.map((x, j) => (j === k ? { ...x, partner_uid: h.uid, name: h.name } : x)))
                      }
                      placeholder="Search customer…"
                      keyOf={h => h.uid}
                      render={h => (
                        <>
                          <span style={{ fontFamily: exo, color: C.text, fontSize: 12, flex: 1 }}>{h.name}</span>
                          <span style={lab}>{h.uid}</span>
                        </>
                      )}
                    />
                  </Td>
                  <Td>
                    <Input
                      value={c.code}
                      disabled={!w}
                      onChange={e => setCust(xs => xs.map((x, j) => (j === k ? { ...x, code: e.target.value } : x)))}
                    />
                  </Td>
                  <Td>
                    <Input
                      value={c.description}
                      disabled={!w}
                      onChange={e =>
                        setCust(xs => xs.map((x, j) => (j === k ? { ...x, description: e.target.value } : x)))
                      }
                    />
                  </Td>
                  <Td>
                    {w && (
                      <Btn
                        small
                        variant="ghost"
                        color="#FB7185"
                        onClick={() => setCust(xs => xs.filter((_, j) => j !== k))}
                      >
                        REMOVE
                      </Btn>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section
        title="SUBSTITUTE GOODS & SERVICES"
        sub="GOODS & SERVICES THAT CAN REPLACE THIS ONE"
        right={
          w && (
            <Btn
              small
              onClick={() =>
                setSubs(c => [
                  ...c,
                  asRow({
                    code: '',
                    name: '',
                    priority: String(c.length + 1),
                    ratio: '1',
                    from: todayIso(),
                    to: '',
                    note: '',
                  }),
                ])
              }
            >
              + ADD
            </Btn>
          )
        }
      >
        {subs.length === 0 ? (
          <div style={lab}>NONE</div>
        ) : (
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <Th>SUBSTITUTE</Th>
                <Th>PRIORITY</Th>
                <Th>QTY PER 1</Th>
                <Th>FROM</Th>
                <Th>TO</Th>
                <Th>NOTE</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {subs.map((c, k) => (
                <tr key={k}>
                  <Td style={{ width: 280 }}>
                    <Search
                      rpc="fn_itemx_item_search"
                      supabase={supabase}
                      tenant={tenant}
                      value={c.code}
                      disabled={!w}
                      onPick={h =>
                        setSubs(xs => xs.map((x, j) => (j === k ? { ...x, code: h.code, name: h.name } : x)))
                      }
                      keyOf={h => h.code}
                      render={h => (
                        <>
                          <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                          <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
                        </>
                      )}
                    />
                  </Td>
                  {(['priority', 'ratio'] as const).map(f => (
                    <Td key={f} style={{ width: 90 }}>
                      <Input
                        type="number"
                        value={c[f]}
                        disabled={!w}
                        onChange={e => setSubs(xs => xs.map((x, j) => (j === k ? { ...x, [f]: e.target.value } : x)))}
                      />
                    </Td>
                  ))}
                  {(['from', 'to'] as const).map(f => (
                    <Td key={f} style={{ width: 150 }}>
                      <Input
                        type="date"
                        value={c[f]}
                        disabled={!w}
                        onChange={e => setSubs(xs => xs.map((x, j) => (j === k ? { ...x, [f]: e.target.value } : x)))}
                      />
                    </Td>
                  ))}
                  <Td>
                    <Input
                      value={c.note}
                      disabled={!w}
                      onChange={e => setSubs(xs => xs.map((x, j) => (j === k ? { ...x, note: e.target.value } : x)))}
                    />
                  </Td>
                  <Td>
                    {w && (
                      <Btn
                        small
                        variant="ghost"
                        color="#FB7185"
                        onClick={() => setSubs(xs => xs.filter((_, j) => j !== k))}
                      >
                        REMOVE
                      </Btn>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(d.substitute_for || []).length > 0 && (
          <div style={{ ...lab, marginTop: 8 }}>
            THIS CAN REPLACE · <span style={{ color: C.text }}>{(d.substitute_for as string[]).join(', ')}</span>
          </div>
        )}
      </Section>

      <div style={grid(2)}>
        <Section title="SALES PRICES" sub="EDIT ON THE SALES PRICES TAB">
          {(d.prices || []).length === 0 ? (
            <div style={lab}>NO PRICES</div>
          ) : (
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  <Th>LIST</Th>
                  <Th>CUSTOMER</Th>
                  <Th>FROM QTY</Th>
                  <Th>PRICE</Th>
                  <Th>FROM</Th>
                  <Th>TO</Th>
                </tr>
              </thead>
              <tbody>
                {(d.prices as Any[]).map(x => (
                  <tr key={x.id}>
                    <Td style={{ fontFamily: mono }}>{x.list}</Td>
                    <Td style={{ fontFamily: exo }}>{x.partner_uid ? x.partner_name : 'All customers'}</Td>
                    <Td style={{ fontFamily: mono }}>{fmt(x.min_qty)}</Td>
                    <Td style={{ fontFamily: mono, color: C.text }}>
                      {fmt(x.price)} {x.currency}
                      {Number(x.per_qty) !== 1 ? ` / ${fmt(x.per_qty)}` : ''}
                    </Td>
                    <Td style={{ fontFamily: mono }}>{x.from}</Td>
                    <Td style={{ fontFamily: mono }}>{x.to || '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
        <Section title="STOCK ON HAND" sub={`${i.base_uom || ''}`}>
          {(d.stock || []).length === 0 ? (
            <div style={lab}>NO STOCK</div>
          ) : (
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  <Th>SITE</Th>
                  <Th>BIN</Th>
                  <Th>LOT</Th>
                  <Th>ON HAND</Th>
                  <Th>LAST MOVE</Th>
                </tr>
              </thead>
              <tbody>
                {(d.stock as Any[]).map((x, k) => (
                  <tr key={k}>
                    <Td style={{ fontFamily: mono }}>{x.site_code}</Td>
                    <Td style={{ fontFamily: mono }}>{x.bin_code || '—'}</Td>
                    <Td style={{ fontFamily: mono }}>{x.lot_no || '—'}</Td>
                    <Td style={{ fontFamily: mono, color: C.text }}>{fmt(x.qty_on_hand)}</Td>
                    <Td style={{ fontFamily: mono }}>
                      {x.last_move_at ? new Date(x.last_move_at).toLocaleDateString() : ''}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>

      <FilesSection
        d={d}
        meta={meta}
        supabase={supabase}
        tenant={tenant}
        flash={flash}
        code={code}
        onChanged={() => load(code)}
      />
    </>
  )
}
