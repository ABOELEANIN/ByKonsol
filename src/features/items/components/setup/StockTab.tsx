// Item setup: STOCK tab (goods_services.site, goods_services.stock_move, goods_services.stock_balance).
import { dayText, momentText } from '@/shared/lib/when'
import { RecordButtons, useSaving } from './record'
import { useT } from '@/infra/i18n/client'
import { shownText } from '@/infra/i18n/shown'
import { itemxSiteSave, itemxStock, itemxStockPost } from '../../data/items'
import { useCallback, useEffect, useState } from 'react'
import { Badge, Btn, C, Drawer, Empty, Field, Input, Select, Td, Th, exo, mono } from '@/shared/ui/kit'
import { SitePlace } from '@/shared/ui/SitePlace'
import { CUSTOMS_REGIMES, regimeLabel } from '@/shared/lib/customsRegime'
import { todayIso } from '@/shared/lib/format'
import { type Any, asRow, s, lab, fmt, MOVE_TYPES, MOVE_LABEL, opt, grid, Section, Search, type P } from './shared'
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { press } from '@/shared/ui/press'
import { useLatest } from '@/shared/lib/useLatest'
import { COSTED, moveReady, moveToPost } from '../../lib/setupRules'

/** An empty list; nothing when it is not known whether it is empty */
const NothingYet = ({ why, text }: { why: string; text: string }) => (why ? null : <Empty>{text}</Empty>)

/** A new site is on the mainland unless another regime is chosen */
const SITE_REGIMES = [...CUSTOMS_REGIMES].sort(
  (a, b) => Number(b.value === 'DOMESTIC') - Number(a.value === 'DOMESTIC'),
)

type ChipProps = { x: Any; on: boolean; onPick: () => void; onEdit: false | (() => void) }
const SiteChip = ({ x, on, onPick, onEdit }: ChipProps) => (
  <div
    style={{
      padding: '8px 12px',
      borderRadius: 6,
      border: `1px solid ${on ? '#129AF1' : C.border}`,
    }}
  >
    <span {...press(onPick)} style={{ cursor: 'pointer' }}>
      <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{x.code}</span>{' '}
      <span style={lab}>
        {x.name} · {regimeLabel(x.regime)}
      </span>
    </span>
    {onEdit && (
      <span {...press(onEdit)} style={{ ...lab, color: '#129AF1', marginInlineStart: 8, cursor: 'pointer' }}>
        EDIT
      </span>
    )}
  </div>
)
const BelowReorder = ({ rows }: { rows: Any[] }) => (
  <Section title="BELOW REORDER POINT" sub="FROM GOODS_SERVICES.GOODS_SERVICES_TRADE">
    <table style={{ borderCollapse: 'collapse', width: '100%' }}>
      <thead>
        <tr>
          <Th>GOODS/SERVICE</Th>
          <Th>DESCRIPTION</Th>
          <Th>ON HAND</Th>
          <Th>REORDER POINT</Th>
          <Th>REORDER QTY</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.item_code}>
            <Td style={{ fontFamily: mono, color: C.text }}>{r.item_code}</Td>
            <Td style={{ fontFamily: exo }}>{r.item_name}</Td>
            <Td style={{ fontFamily: mono, color: '#FB7185' }}>{fmt(r.on_hand)}</Td>
            <Td style={{ fontFamily: mono }}>{fmt(r.reorder_point)}</Td>
            <Td style={{ fontFamily: mono }}>{fmt(r.reorder_qty)}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  </Section>
)
const Balances = ({ rows }: { rows: Any[] }) => (
  <table style={{ borderCollapse: 'collapse', width: '100%' }}>
    <thead>
      <tr>
        <Th>GOODS/SERVICE</Th>
        <Th>DESCRIPTION</Th>
        <Th>SITE</Th>
        <Th>BIN</Th>
        <Th>LOT</Th>
        <Th>EXPIRY</Th>
        <Th>ON HAND</Th>
        <Th>LAST MOVE</Th>
      </tr>
    </thead>
    <tbody>
      {rows.map((r, k) => (
        <tr key={k}>
          <Td style={{ fontFamily: mono, color: C.text }}>{r.item_code}</Td>
          <Td
            dir="auto"
            style={{
              fontFamily: exo,
              maxWidth: 300,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {r.item_name}
          </Td>
          <Td style={{ fontFamily: mono }}>{r.site}</Td>
          <Td style={{ fontFamily: mono }}>{r.bin || '—'}</Td>
          <Td style={{ fontFamily: mono }}>{r.lot || '—'}</Td>
          <Td style={{ fontFamily: mono, color: r.expiry && r.expiry < todayIso() ? '#FB7185' : undefined }}>
            {r.expiry || '—'}
          </Td>
          <Td style={{ fontFamily: mono, color: Number(r.qty) < 0 ? '#FB7185' : C.text }}>
            {fmt(r.qty)} {r.uom}
          </Td>
          <Td style={{ fontFamily: mono }}>{r.last ? dayText(r.last) : ''}</Td>
        </tr>
      ))}
    </tbody>
  </table>
)
const Moves = ({ rows }: { rows: Any[] }) => (
  <table style={{ borderCollapse: 'collapse', width: '100%' }}>
    <thead>
      <tr>
        <Th>#</Th>
        <Th>WHEN</Th>
        <Th>GOODS/SERVICE</Th>
        <Th>SITE</Th>
        <Th>LOT</Th>
        <Th>TYPE</Th>
        <Th>QTY</Th>
        <Th>DOCUMENT</Th>
        <Th>BY</Th>
        <Th>NOTE</Th>
      </tr>
    </thead>
    <tbody>
      {rows.map(r => (
        <tr key={r.id}>
          <Td style={{ fontFamily: mono }}>{r.id}</Td>
          <Td style={{ fontFamily: mono }}>{momentText(r.moved_at)}</Td>
          <Td style={{ fontFamily: mono, color: C.text }}>{r.item_code}</Td>
          <Td style={{ fontFamily: mono }}>{r.site_code}</Td>
          <Td style={{ fontFamily: mono }}>{r.lot_no || '—'}</Td>
          <Td>
            <Badge color={Number(r.qty) > 0 ? '#22C55E' : '#FB7185'}>{r.move_type}</Badge>
          </Td>
          <Td style={{ fontFamily: mono, color: C.text }}>{fmt(r.qty)}</Td>
          <Td style={{ fontFamily: mono }}>{[r.source_doc_type, r.source_doc_ref].filter(Boolean).join(' ')}</Td>
          <Td style={{ fontFamily: mono }}>{r.created_by}</Td>
          <Td style={{ fontFamily: exo }}>{r.note}</Td>
        </tr>
      ))}
    </tbody>
  </table>
)

// ================================================================ STOCK
const some = (rows?: Any[] | null) => !!rows?.length
type SitesProps = {
  sites: Any[]
  site: string
  canWrite: boolean
  setSite: (code: string) => void
  setSiteEdit: (site: Any) => void
}
function Sites({ sites, site, canWrite: w, setSite, setSiteEdit }: SitesProps) {
  return (
    <Section title="SITES & WAREHOUSES" right={w && <Btn onClick={() => setSiteEdit({} as Any)}>+ NEW SITE</Btn>}>
      {sites.length === 0 ? (
        <Empty>ADD A SITE FIRST · STOCK IS KEPT PER SITE</Empty>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {sites.map(x => (
            <SiteChip
              key={x.code}
              x={x}
              on={site === x.code}
              onPick={() => setSite(site === x.code ? '' : x.code)}
              onEdit={w && (() => setSiteEdit(x))}
            />
          ))}
        </div>
      )}
    </Section>
  )
}

export function StockTab({ meta, supabase, tenant, flash, reloadMeta }: P) {
  const sites = (meta.sites || []) as Any[]
  const [site, setSite] = useState('')
  const [q, setQ] = useState('')
  const [data, setData] = useState<Any>(asRow({ balances: [], moves: [], below_reorder: [] }))
  const [move, setMove] = useState<Any | null>(null)
  const [siteEdit, setSiteEdit] = useState<Any | null>(null)
  const w = !!meta.can_write
  const [why, setWhy] = useState('')
  const ask = useLatest()
  const load = useCallback(async () => {
    const latest = ask()
    const { data, error } = await itemxStock(supabase, {
      p_tenant: tenant,
      p_q: q || null,
      p_site: site || null,
      p_limit: 500,
    })
    if (!latest()) return
    setWhy(unread({ error }))
    if (error) return
    setData(data as Any)
  }, [ask, supabase, tenant, q, site])
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [load])
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Sites {...{ sites, site, setSite, setSiteEdit }} canWrite={w} />
      <NoAnswer why={why} again={load} />
      {some(data.below_reorder) && <BelowReorder rows={data.below_reorder} />}
      <Section
        title="STOCK ON HAND"
        sub="GOODS_SERVICES.STOCK_BALANCE"
        right={
          <>
            <Input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search goods/service…"
              style={{ width: 240 }}
            />
            {w && sites.length > 0 && (
              <Btn onClick={() => setMove({ move_type: 'RECEIPT', site_code: site || sites[0].code, qty: '' } as Any)}>
                + POST STOCK MOVE
              </Btn>
            )}
          </>
        }
      >
        {!some(data.balances) ? <NothingYet why={why} text="NO STOCK YET" /> : <Balances rows={data.balances} />}
      </Section>
      <Section title="LATEST STOCK MOVES" sub="GOODS_SERVICES.STOCK_MOVE · NEVER EDITED, CORRECT WITH A NEW MOVE">
        {!some(data.moves) ? <NothingYet why={why} text="NO MOVES YET" /> : <Moves rows={data.moves} />}
      </Section>
      {move && (
        <MoveDrawer
          row={move}
          sites={sites}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setMove(null)}
          onSaved={() => {
            setMove(null)
            load()
          }}
        />
      )}
      {siteEdit && (
        <SiteDrawer
          row={siteEdit}
          supabase={supabase}
          tenant={tenant}
          flash={flash}
          onClose={() => setSiteEdit(null)}
          onSaved={() => {
            setSiteEdit(null)
            reloadMeta()
          }}
        />
      )}
    </div>
  )
}

function SiteDrawer({
  row,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const t = useT()
  const isNew = !row.code
  const [f, setF] = useState<Any>({
    code: s(row.code),
    name: shownText(s(row.name), s(row.name_ar)),
    name_ar: s(row.name_ar),
    regime: s(row.regime) || SITE_REGIMES[0].value,
    place: s(row.place),
  } as Any)
  const { busy, run } = useSaving(flash)
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  const save = () =>
    run(
      itemxSiteSave(supabase, { p_tenant: tenant, p_site: f, p_is_new: isNew }),
      isNew ? 'Site added' : 'Site saved',
      onSaved,
    )
  return (
    <Drawer
      open
      onClose={onClose}
      width={480}
      kicker="SITES & WAREHOUSES"
      title={isNew ? 'New site' : row.code}
      footer={
        <RecordButtons
          busy={busy}
          ready={!!(f.code.trim() && f.name.trim() && f.place)}
          onSave={save}
          onClose={onClose}
        />
      }
    >
      {isNew && (
        <Field label="SITE CODE" required>
          <Input
            value={f.code}
            onChange={e =>
              up({
                code: e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9_-]/g, '')
                  .slice(0, 20),
              })
            }
            placeholder="e.g. MAIN"
          />
        </Field>
      )}
      <Field label="NAME" required>
        <Input value={f.name} onChange={e => up({ name: e.target.value })} />
      </Field>
      <Field label="PLACE" required>
        <SitePlace tenant={tenant} value={f.place} name={s(row.place_name)} onChange={place => up({ place })} />
      </Field>
      <Field label="CUSTOMS REGIME">
        {isNew ? (
          <Select value={f.regime} onChange={(v: string) => up({ regime: v })} options={SITE_REGIMES} />
        ) : (
          <Input value={t(regimeLabel(f.regime))} disabled />
        )}
      </Field>
    </Drawer>
  )
}

function MoveDrawer({
  row,
  sites,
  supabase,
  tenant,
  flash,
  onClose,
  onSaved,
}: {
  row: Any
  sites: Any[]
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  onClose: () => void
  onSaved: () => void
}) {
  const [f, setF] = useState<Any>({
    ...row,
    item_code: '',
    item_name: '',
    lot_no: '',
    bin_code: '',
    to_site: '',
    ref: '',
    doc_type: '',
    note: '',
    unit_cost: '',
    currency: 'EGP',
  } as Any)
  const { busy, run } = useSaving(flash)
  const up = (x: Partial<Any>) => setF(v => ({ ...v, ...x }))
  const save = () =>
    run(itemxStockPost(supabase, { p_tenant: tenant, p_move: moveToPost(f) }), 'Stock move posted', onSaved)
  const siteOpts = sites.map(x => ({ value: x.code, label: `${x.code} · ${x.name}` }))
  return (
    <Drawer
      open
      onClose={onClose}
      width={560}
      kicker="STOCK"
      title="Post stock move"
      footer={
        <>
          <Btn variant="ghost" color={C.sec} onClick={onClose} disabled={busy}>
            CANCEL
          </Btn>
          <Btn disabled={busy || !moveReady(f)} onClick={save}>
            {busy ? 'POSTING…' : 'POST'}
          </Btn>
        </>
      }
    >
      <Field label="MOVE TYPE" required>
        <Select
          value={f.move_type}
          onChange={(v: string) => up({ move_type: v })}
          options={opt(MOVE_TYPES, MOVE_LABEL)}
        />
      </Field>
      <Field label="GOODS/SERVICE" required>
        <Search
          rpc="fn_itemx_item_search"
          supabase={supabase}
          tenant={tenant}
          value={f.item_code}
          onPick={h => up({ item_code: h.code, item_name: h.name })}
          keyOf={h => h.code}
          render={h => (
            <>
              <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
              <span style={{ fontFamily: exo, color: C.sec, fontSize: 12, flex: 1 }}>{h.name}</span>
            </>
          )}
        />
      </Field>
      <div style={grid(2)}>
        <Field label="SITE" required>
          <Select value={f.site_code} onChange={(v: string) => up({ site_code: v })} options={siteOpts} />
        </Field>
        {f.move_type === 'TRANSFER' && (
          <Field label="TO SITE" required>
            <Select
              value={f.to_site}
              onChange={(v: string) => up({ to_site: v })}
              options={[{ value: '', label: '—' }, ...siteOpts]}
            />
          </Field>
        )}
        {/* for a transfer: the bin that the goods leave */}
        <Field label="BIN">
          <Input value={f.bin_code} onChange={e => up({ bin_code: e.target.value })} />
        </Field>
        <Field label={f.move_type === 'ADJUST' ? 'QUANTITY (+ OR −)' : 'QUANTITY'} required>
          <Input type="number" value={f.qty} onChange={e => up({ qty: e.target.value })} />
        </Field>
        <Field label="LOT">
          <Input value={f.lot_no} onChange={e => up({ lot_no: e.target.value })} />
        </Field>
        <Field label="DOCUMENT TYPE">
          <Input
            value={f.doc_type}
            placeholder="PO, SO, SHIPMENT…"
            onChange={e => up({ doc_type: e.target.value.toUpperCase() })}
          />
        </Field>
        <Field label="DOCUMENT NO.">
          <Input value={f.ref} onChange={e => up({ ref: e.target.value })} />
        </Field>
        {COSTED.includes(f.move_type) && (
          <>
            <Field label="UNIT COST">
              <Input type="number" value={f.unit_cost} onChange={e => up({ unit_cost: e.target.value })} />
            </Field>
            <Field label="CURRENCY">
              <Input value={f.currency} onChange={e => up({ currency: e.target.value.toUpperCase().slice(0, 3) })} />
            </Field>
          </>
        )}
      </div>
      <Field label="NOTE">
        <Input value={f.note} onChange={e => up({ note: e.target.value })} />
      </Field>
    </Drawer>
  )
}
