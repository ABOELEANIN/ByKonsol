'use client'
import { itemDisplayName } from '@/shared/lib/itemName'
import { C, Select, Td } from '@/shared/ui/kit'
import { Hint, Table, Value, Word } from '@/shared/ui/register'
import { choosePayer } from '../data/provider'
import type { Change } from '../hooks/useChange'
import { money, nodeName, type Payer, type Work } from '../lib/provider'
import { Data } from './parts'

const ROLES: Record<Payer, string> = {
  MAIN: 'MAIN TRANSPORT',
  TRUCKING: 'INLAND TRUCKING',
  CLEARANCE: 'CUSTOMS CLEARANCE',
  SUPPLIER: 'SUPPLIER',
  OWN: 'YOUR ORGANIZATION',
}

/** The tariff charges of a shipment and who pays each one: by the rule of its place on the journey, or as Logistics chose */
export function Payers({ id, work, busy, change }: { id: string; work: Work; busy: boolean; change: Change }) {
  if (!work.tariffs?.length) return null
  const has = work.jobs.filter(j => j.status !== 'REFUSED' && j.status !== 'CANCELLED')
  const who = (slot: Payer) => has.find(j => j.slot === slot)?.provider
  return (
    <section style={{ borderTop: `1px solid ${C.border}`, padding: '14px 0' }}>
      <h3 style={{ margin: '0 0 8px', fontSize: 12, color: C.faint, fontWeight: 700 }}>WHO PAYS THE TARIFF CHARGES</h3>
      <Table heads={['CHARGE', 'PAID AT', 'TARIFF OF', 'BY THE TARIFF', 'PAID BY']}>
        {work.tariffs.map(t => (
          <tr key={t.item}>
            <Data>{itemDisplayName({ description: t.name, names: t.names })}</Data>
            <Td>
              <Word>{nodeName(t.node)}</Word>
            </Td>
            <Data>{[t.party, t.no].filter(Boolean).join(' · ')}</Data>
            <Data>{t.expected ? money(t.expected, t.currency ?? '') : ''}</Data>
            <Td style={{ minWidth: 210 }}>
              {work.may_pay ? (
                <Select
                  aria-label="PAID BY"
                  value={t.chosen ?? ''}
                  disabled={busy}
                  onChange={slot =>
                    void change(db => choosePayer(db, { p_shipment: id, p_item: t.item, p_slot: slot }), 'Payer saved')
                  }
                  placeholder="By the rule"
                  options={[
                    ...has.map(j => ({ value: j.slot, label: ROLES[j.slot] })),
                    { value: 'SUPPLIER', label: ROLES.SUPPLIER },
                    { value: 'OWN', label: ROLES.OWN },
                  ]}
                />
              ) : (
                <Word>{ROLES[t.slot]}</Word>
              )}
              {who(t.slot) && (
                <div style={{ color: C.sec, fontSize: 12, marginTop: 4 }}>
                  <Value>{who(t.slot)}</Value>
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>
      <Hint>
        By the rule the trucker pays the tolls, the forwarder what the carrier asks, and the customs broker the other
        charges at the ports. They claim the money back with a claim request. The supplier pays CargoX and ILAC.
      </Hint>
    </section>
  )
}
