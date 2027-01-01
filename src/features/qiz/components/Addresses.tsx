import { Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { Card, grid, Hint, nowrap, Table, Value } from '@/shared/ui/register'
import type { QizPage } from '../hooks/useQiz'
import { addressForm, type AddressForm, type Home } from '../lib/qiz'
import { FormWindow } from './parts'

/** Where each factory is approved to produce; an export names one of these addresses */
export function Addresses({ m, home }: { m: QizPage; home: Home }) {
  const factory = (id: string) => home.facilities.find(f => f.id === id)?.name
  return (
    <Card
      title="APPROVED PRODUCTION ADDRESSES"
      right={
        <Btn
          small
          disabled={!home.on || !home.facilities.length}
          onClick={() => m.address.open(addressForm(home.facilities[0]?.id ?? ''))}
        >
          + NEW ADDRESS
        </Btn>
      }
    >
      {home.addresses.length === 0 ? (
        <Empty>No production addresses yet. Add a factory first.</Empty>
      ) : (
        <Table list="production-addresses" heads={['FACTORY', 'ADDRESS', 'APPROVAL', 'VALID', '']}>
          {home.addresses.map(a => (
            <tr key={a.id}>
              <Td style={{ color: C.text }}>
                <Value>{factory(a.facility_id)}</Value>
              </Td>
              <Td>
                <Value>{a.address}</Value>
              </Td>
              <Td>
                <Value>{a.approval_ref}</Value>
              </Td>
              <Td style={nowrap}>
                <Value>
                  {a.approved_on} – {a.ended_on || '…'}
                </Value>
              </Td>
              <Td>
                <Btn
                  small
                  variant="ghost"
                  disabled={!home.on}
                  onClick={() => m.address.open(addressForm(a.facility_id, a))}
                >
                  EDIT
                </Btn>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

export function AddressWindow({ m, home }: { m: QizPage; home: Home }) {
  const { row: f, change, close } = m.address
  if (!f) return null
  const set = (part: Partial<AddressForm>) => change(x => ({ ...x, ...part }))
  const box = (k: keyof AddressForm, max: number) => (
    <Input value={f[k]} maxLength={max} onChange={e => set({ [k]: e.target.value })} />
  )
  const day = (k: keyof AddressForm) => <Input type="date" value={f[k]} onChange={e => set({ [k]: e.target.value })} />
  return (
    <FormWindow title={f.id ? 'EDIT ADDRESS' : 'NEW ADDRESS'} busy={m.busy} close={close} save={() => m.saveAddress(f)}>
      <div style={grid}>
        <Field label="FACTORY" required>
          <Select
            value={f.facility_id}
            disabled={!!f.id}
            onChange={facility_id => set({ facility_id })}
            options={home.facilities.map(x => ({ value: x.id, label: x.name }))}
          />
        </Field>
        <Field label="ADDRESS" required>
          {box('address', 300)}
        </Field>
        <Field label="NUMBER OF THE APPROVAL" required>
          {box('approval_ref', 200)}
        </Field>
        <Field label="APPROVED ON" required>
          {day('approved_on')}
        </Field>
        <Field label="LAST DAY">{day('ended_on')}</Field>
        <Field label="NOTE">{box('note', 2000)}</Field>
      </div>
      <Hint>An export counts as made here only from the day of the approval to its last day.</Hint>
    </FormWindow>
  )
}
