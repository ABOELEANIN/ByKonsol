'use client'
import type { DetailsM } from './useDetailsTab'
import { Btn, Field, Input, Select, Td, Th } from '@/shared/ui/kit'
import { type Any, asRow, s, lab, grid, Section, Check } from './shared'

export default function DetailsStock({ m }: { m: DetailsM }) {
  const { it, mf, setMf, tr, setTr, packs, setPacks, w, i, plOpts, upPack, rtOpts, num } = m
  return (
    <>
      {!it.is_service && (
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
                  <tr key={n}>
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
                    <Td>
                      <Input
                        type="number"
                        value={k.qty_in_base}
                        disabled={!w}
                        style={{ width: 90 }}
                        onChange={e => upPack(n, { qty_in_base: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <Input
                        value={k.barcode}
                        disabled={!w}
                        style={{ width: 150 }}
                        onChange={e => upPack(n, { barcode: e.target.value.replace(/\s/g, '') })}
                      />
                    </Td>
                    <Td>
                      <Input
                        type="number"
                        value={k.length_m}
                        disabled={!w}
                        style={{ width: 80 }}
                        onChange={e => upPack(n, { length_m: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <Input
                        type="number"
                        value={k.width_m}
                        disabled={!w}
                        style={{ width: 80 }}
                        onChange={e => upPack(n, { width_m: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <Input
                        type="number"
                        value={k.height_m}
                        disabled={!w}
                        style={{ width: 80 }}
                        onChange={e => upPack(n, { height_m: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <Input
                        type="number"
                        value={k.gross_weight_kg}
                        disabled={!w}
                        style={{ width: 80 }}
                        onChange={e => upPack(n, { gross_weight_kg: e.target.value })}
                      />
                    </Td>
                    <Td>
                      <Check
                        label=""
                        checked={!!k.is_purchase}
                        disabled={!w}
                        onChange={v => upPack(n, { is_purchase: v })}
                      />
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
                        <Btn
                          small
                          variant="ghost"
                          color="#FB7185"
                          onClick={() => setPacks(v => v.filter((_, j) => j !== n))}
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
      )}

      {!it.is_service && (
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
                  style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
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
      )}

      {!it.is_service && (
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
                  style={!w ? { pointerEvents: 'none', opacity: 0.6 } : undefined}
                  onChange={(v: string) => setTr(x => ({ ...x, default_price_list: v }) as Any)}
                  options={plOpts}
                />
              </Field>
            </div>
          )}
        </Section>
      )}
    </>
  )
}
