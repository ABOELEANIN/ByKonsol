'use client'
import type { DetailsM } from './useDetailsTab'
import { Btn, Field, Input, Select, Td, Th } from '@/shared/ui/kit'
import { type Any, asRow, s, lab, grid, Section, Check } from './shared'

/** One pack: its code, what is in it, its barcode and its size */
function PackRow({ m, k, n }: { m: DetailsM; k: Any; n: number }) {
  const { setPacks, w, upPack } = m
  const size = (field: string, width: number) => (
    <Input
      type="number"
      value={s(k[field])}
      disabled={!w}
      style={{ width }}
      onChange={e => upPack(n, { [field]: e.target.value })}
    />
  )
  return (
    <tr>
      <Td>
        <Input
          value={k.pack_code}
          disabled={!w}
          placeholder="CTN"
          style={{ width: 90 }}
          onChange={e =>
            upPack(n, {
              pack_code: e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9_-]/g, '')
                .slice(0, 20),
            })
          }
        />
      </Td>
      <Td>{size('qty_in_base', 90)}</Td>
      <Td>
        <Input
          value={k.barcode}
          disabled={!w}
          style={{ width: 150 }}
          onChange={e => upPack(n, { barcode: e.target.value.replace(/\s/g, '') })}
        />
      </Td>
      <Td>{size('length_m', 80)}</Td>
      <Td>{size('width_m', 80)}</Td>
      <Td>{size('height_m', 80)}</Td>
      <Td>{size('gross_weight_kg', 80)}</Td>
      <Td>
        <Check label="" checked={!!k.is_purchase} disabled={!w} onChange={v => upPack(n, { is_purchase: v })} />
      </Td>
      <Td>
        <Check
          label=""
          checked={!!k.stackable}
          disabled={!w}
          onChange={v => upPack(n, v ? { stackable: true } : { stackable: false, max_stack: '' })}
        />
      </Td>
      <Td>
        <Input
          type="number"
          value={k.max_stack}
          disabled={!w || !k.stackable}
          style={{ width: 70 }}
          onChange={e => upPack(n, { max_stack: e.target.value })}
        />
      </Td>
      <Td>
        {w && (
          <Btn small variant="ghost" color="#FB7185" onClick={() => setPacks(v => v.filter((_, j) => j !== n))}>
            REMOVE
          </Btn>
        )}
      </Td>
    </tr>
  )
}

function Packs({ m }: { m: DetailsM }) {
  const { packs, setPacks, w, i } = m
  return (
    <Section
      title="PACKS & CARTONS"
      sub="GOODS_SERVICES.GOODS_SERVICES_PACK · BARCODE AND SIZE OF EACH PACK"
      right={
        w && (
          <Btn
            small
            onClick={() =>
              setPacks(c => [
                ...c,
                asRow({
                  pack_code: '',
                  qty_in_base: '',
                  is_purchase: false,
                  barcode: '',
                  length_m: '',
                  width_m: '',
                  height_m: '',
                  gross_weight_kg: '',
                  stackable: true,
                  max_stack: '',
                }),
              ])
            }
          >
            + ADD
          </Btn>
        )
      }
    >
      {packs.length === 0 ? (
        <div style={lab}>NONE</div>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <Th>PACK</Th>
              <Th>{`QTY IN ${i.base_uom || 'BASE UNIT'}`}</Th>
              <Th>BARCODE (GTIN)</Th>
              <Th>LENGTH (M)</Th>
              <Th>WIDTH (M)</Th>
              <Th>HEIGHT (M)</Th>
              <Th>GROSS KG</Th>
              <Th>PURCHASE PACK</Th>
              <Th>STACKABLE</Th>
              <Th>MAX STACK</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {packs.map((k, n) => (
              <PackRow key={n} {...{ m, k, n }} />
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

function Manufacturing({ m }: { m: DetailsM }) {
  const { mf, setMf, w, rtOpts, num } = m
  return (
    <Section
      title="MANUFACTURING"
      sub="GOODS_SERVICES.GOODS_SERVICES_MANUFACTURE"
      right={<Check label="USE" checked={!!mf} disabled={!w} onChange={v => setMf(v ? ({} as Any) : null)} />}
    >
      {!mf ? (
        <div style={lab}>NOT USED FOR THIS GOODS/SERVICE</div>
      ) : (
        <div style={grid(3)}>
          {num('SHELF LIFE (DAYS)', mf, setMf, 'shelf_life_days')}
          {num('MIN. LIFE LEFT AT DISPATCH (DAYS)', mf, setMf, 'min_remaining_life_days')}
          <Field label="ROUTING">
            <Select
              value={s(mf.routing_code)}
              disabled={!w}
              onChange={(v: string) => setMf(x => ({ ...x, routing_code: v }) as Any)}
              options={rtOpts}
            />
          </Field>
          {num('PRODUCTION LEAD TIME (DAYS)', mf, setMf, 'production_lead_days')}
          {num('MIN. BATCH QTY', mf, setMf, 'min_batch_qty')}
          {num('BATCH MULTIPLE', mf, setMf, 'batch_multiple')}
        </div>
      )}
    </Section>
  )
}

function Trading({ m }: { m: DetailsM }) {
  const { tr, setTr, w, plOpts, num } = m
  return (
    <Section
      title="TRADING & STOCK LEVELS"
      sub="GOODS_SERVICES.GOODS_SERVICES_TRADE"
      right={<Check label="USE" checked={!!tr} disabled={!w} onChange={v => setTr(v ? ({} as Any) : null)} />}
    >
      {!tr ? (
        <div style={lab}>NOT USED FOR THIS GOODS/SERVICE</div>
      ) : (
        <div style={grid(4)}>
          {num('REORDER POINT', tr, setTr, 'reorder_point')}
          {num('REORDER QTY', tr, setTr, 'reorder_qty')}
          {num('MIN QTY', tr, setTr, 'min_qty')}
          {num('MAX QTY', tr, setTr, 'max_qty')}
          {num('SAFETY STOCK', tr, setTr, 'safety_stock')}
          {num('LEAD TIME (DAYS)', tr, setTr, 'lead_time_days')}
          <Field label="DEFAULT BIN">
            <Input
              value={s(tr.default_bin)}
              disabled={!w}
              onChange={e => setTr(x => ({ ...x, default_bin: e.target.value }) as Any)}
            />
          </Field>
          <Field label="DEFAULT PRICE LIST">
            <Select
              value={s(tr.default_price_list)}
              disabled={!w}
              onChange={(v: string) => setTr(x => ({ ...x, default_price_list: v }) as Any)}
              options={plOpts}
            />
          </Field>
        </div>
      )}
    </Section>
  )
}

export default function DetailsStock({ m }: { m: DetailsM }) {
  if (m.it.is_service) return null
  return (
    <>
      <Packs m={m} />

      <Manufacturing m={m} />

      <Trading m={m} />
    </>
  )
}
