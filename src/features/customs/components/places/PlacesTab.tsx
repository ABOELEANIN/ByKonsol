'use client'
import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, grid, RecordWindow, Table, Tick, Value, Word } from '@/shared/ui/register'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { usePlaces, type PlacesPage } from '../../hooks/usePlaces'
import type { Customs } from '../../hooks/useCustoms'
import { MISSING, REFUSED, USES } from '../../lib/places'
import type { OwnPlace, PlacesHome } from '../../lib/places'
import { PlacePicker } from '../declaration/PlacePicker'

const NEW: OwnPlace = {
  ...{ place_code: '', name: null, for_filing: false, for_loading: false, for_discharge: false },
  ...{ own_code: '', office_code: '', note: '', proof_ref: '', proof_on: '', proof_by: null, unconfirmed: [] },
}

function OwnPlaces({ rows, open }: { rows: OwnPlace[]; open: (p: OwnPlace) => void }) {
  return (
    <Card
      title="PLACES OF THE ORGANIZATION"
      right={
        <Btn small onClick={() => open(NEW)}>
          + NEW PLACE
        </Btn>
      }
    >
      {rows.length === 0 ? (
        <Empty>No places chosen yet. The places you add stand first when you fill in a declaration.</Empty>
      ) : (
        <Table heads={['PLACE', 'USED FOR', 'OWN CODE', 'CODE OF THE CUSTOMS OFFICE', 'PROOF', 'NOTE', '']}>
          {rows.map(p => (
            <tr key={p.place_code}>
              <Td style={{ color: C.text }}>
                <Value>{`${p.place_code} · ${p.name || ''}`}</Value>
              </Td>
              <Td>
                <Value>
                  {[p.for_filing && 'POF', p.for_loading && 'POL', p.for_discharge && 'POD']
                    .filter(Boolean)
                    .join(' · ')}
                </Value>
              </Td>
              <Td>
                <Value>{p.own_code || '—'}</Value>
              </Td>
              <Td>
                <Value>{p.office_code || '—'}</Value>
              </Td>
              <Td>
                <Value>{[p.proof_ref, p.proof_on, p.proof_by].filter(Boolean).join(' · ')}</Value>
                {p.unconfirmed.map(u => (
                  <div key={u} style={{ color: C.amber, fontSize: 12 }}>
                    <Word>{USES[u] ?? u}</Word>
                  </div>
                ))}
              </Td>
              <Td>{p.note || ''}</Td>
              <Td>
                <Btn small variant="ghost" onClick={() => open(p)}>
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

function PlaceWindow({ page }: { page: PlacesPage }) {
  const { form: f, setForm } = page
  if (!f) return null
  const set = (part: Partial<OwnPlace>) => setForm({ ...f, ...part })
  return (
    <RecordWindow
      kicker="PLACES OF THE ORGANIZATION"
      title={f.name ? 'EDIT PLACE' : 'NEW PLACE'}
      busy={page.busy}
      close={() => setForm(null)}
      save={() => page.save(f)}
    >
      <div style={grid}>
        <Field label="PLACE" required>
          {f.name ? (
            <Value>{`${f.place_code} · ${f.name}`}</Value>
          ) : (
            <PlacePicker role="POF_IMPORT" value={f.place_code} onChange={place_code => set({ place_code })} />
          )}
        </Field>
        <Field label="OWN CODE">
          <Input value={f.own_code || ''} maxLength={40} onChange={e => set({ own_code: e.target.value })} />
        </Field>
        <Field label="CODE OF THE CUSTOMS OFFICE">
          <Input value={f.office_code || ''} maxLength={40} onChange={e => set({ office_code: e.target.value })} />
        </Field>
        <Field label="PAPER THAT PROVES ITS USE">
          <Input value={f.proof_ref || ''} maxLength={200} onChange={e => set({ proof_ref: e.target.value })} />
        </Field>
        <Field label="DAY OF THE PAPER">
          <Input type="date" value={f.proof_on || ''} onChange={e => set({ proof_on: e.target.value })} />
        </Field>
        <Field label="NOTE">
          <Input value={f.note || ''} maxLength={500} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
      <Tick on={f.for_filing} set={for_filing => set({ for_filing })}>
        Declarations are filed here (POF)
      </Tick>
      <Tick on={f.for_loading} set={for_loading => set({ for_loading })}>
        Goods are loaded here (POL)
      </Tick>
      <Tick on={f.for_discharge} set={for_discharge => set({ for_discharge })}>
        Goods are discharged here (POD)
      </Tick>
    </RecordWindow>
  )
}

/** Declarations from before that lack a place: a person fills them in, nothing is guessed */
function ToComplete({ rows, open }: { rows: PlacesHome['open']; open: (id: string) => void }) {
  if (!rows.length) return null
  return (
    <Card title="DECLARATIONS WITHOUT A NEEDED PLACE">
      <Table list="places-to-complete" heads={['DECLARATION', 'STATUS', 'WHAT IS MISSING', '']}>
        {rows.map(d => (
          <tr key={d.id}>
            <Td style={{ color: C.text }}>
              <Value>{`${d.decl_type} · ${d.declaration_no || '—'}`}</Value>
            </Td>
            <Td>{d.status}</Td>
            <Td>
              {d.missing.map(x => (
                <div key={x}>
                  <Word>{MISSING[x]}</Word>
                </div>
              ))}
            </Td>
            <Td>
              <Btn small variant="ghost" onClick={() => open(d.id)}>
                OPEN
              </Btn>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function Refused({ rows, open }: { rows: PlacesHome['refused']; open: (id: string) => void }) {
  if (!rows.length) return null
  return (
    <Card title="DECLARATIONS WITH A PLACE THAT IS NOT CONFIRMED">
      <Table heads={['DECLARATION', 'STATUS', 'PLACE', 'WHY', '']}>
        {rows.map(d => (
          <tr key={d.id + d.place}>
            <Td style={{ color: C.text }}>
              <Value>{`${d.decl_type} · ${d.declaration_no || '—'}`}</Value>
            </Td>
            <Td>{d.status}</Td>
            <Td>
              <Badge color={C.orange}>{d.place}</Badge> <Value>{d.code}</Value>
            </Td>
            <Td>
              <Word>{REFUSED[d.why]}</Word>
            </Td>
            <Td>
              <Btn small variant="ghost" onClick={() => open(d.id)}>
                OPEN
              </Btn>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

function Differences({ rows, open }: { rows: PlacesHome['differs']; open: (id: string) => void }) {
  if (!rows.length) return null
  return (
    <Card title="DECLARATIONS THAT DIFFER FROM THEIR SHIPMENT">
      <Table list="places-that-differ" heads={['DECLARATION', 'SHIPMENT', 'PLACE', 'DECLARED', 'SHIPPED', '']}>
        {rows.map(d => (
          <tr key={d.id + d.place}>
            <Td style={{ color: C.text }}>
              <Value>{`${d.decl_type} · ${d.declaration_no || '—'}`}</Value>
            </Td>
            <Td>
              <Value>{d.shipment}</Value>
            </Td>
            <Td>
              <Badge color={C.orange}>{d.place}</Badge>
            </Td>
            <Td>
              <Value>{d.declared}</Value>
            </Td>
            <Td>
              <Value>{d.shipped}</Value>
            </Td>
            <Td>
              <Btn small variant="ghost" onClick={() => open(d.id)}>
                OPEN
              </Btn>
            </Td>
          </tr>
        ))}
      </Table>
    </Card>
  )
}

/** The places an organization uses, and the declarations whose places need a look */
export function PlacesTab({ m }: { m: Customs }) {
  const page = usePlaces(m.flash)
  if (!page.home) return <Waiting why={page.why} again={page.load} />
  return (
    <div style={{ padding: 16, display: 'grid', gap: 16 }}>
      <NoAnswer why={page.why} again={page.load} />
      <ToComplete rows={page.home.open} open={m.openDeclaration} />
      <Refused rows={page.home.refused} open={m.openDeclaration} />
      <Differences rows={page.home.differs} open={m.openDeclaration} />
      <OwnPlaces rows={page.home.places} open={page.setForm} />
      <PlaceWindow page={page} />
    </div>
  )
}
