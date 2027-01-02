'use client'
import Link from '@/shared/lib/nav'
import { useLocale } from '@/infra/i18n/client'
import { useModulesOff } from '@/features/company/features'
import { Btn, Field, Input, Select } from '@/shared/ui/kit'
import { useNewLoad, type NewLoad } from '../../hooks/useNewLoad'
import { FLOWS, acidsOf, modeChoices, written, type LoadChoices } from '../../lib/load'
import { grid } from '../detail/fields'
import { font } from '../detail/look'
import { dim, Said } from '../detail/TenderRates'
import { EquipmentBoxes } from './EquipmentBoxes'
import { FitAdvice } from './FitAdvice'
import { OpenRequests } from './OpenRequests'
import { card, cell, List, Problem, title } from './parts'
import { STATUS } from './status'

/** FLOW, then MODE OF TRANSPORT, then COUNTRY OF ORIGIN: each leaves only the requests that fit */
function Filters({ m }: { m: NewLoad }) {
  const lang = useLocale()
  const names = new Intl.DisplayNames([lang, 'en'], { type: 'region' })
  const all = 'All'
  const off = useModulesOff()
  return (
    <div style={{ ...grid, marginBottom: 18 }}>
      <Field label="FLOW">
        <Select
          {...{ value: m.filter.flow, placeholder: all, onChange: flow => m.narrow({ flow }) }}
          options={FLOWS.filter(f => !off.includes(f)).map(f => ({ value: f, label: f }))}
        />
      </Field>
      <Field label="MODE OF TRANSPORT">
        <Select
          {...{ value: m.filter.mode, placeholder: all, onChange: mode => m.narrow({ mode }) }}
          disabled={!m.filter.flow}
          options={modeChoices(m.filter)}
        />
      </Field>
      <Field label="COUNTRY OF ORIGIN">
        <Select
          {...{ value: m.filter.country, placeholder: all, onChange: country => m.narrow({ country }) }}
          disabled={!m.filter.mode}
          options={m.countries.map(c => ({ value: c, label: `${c} · ${names.of(c) ?? c}` }))}
        />
      </Field>
    </div>
  )
}

/** What waits for a decision or for the last step, and what was refused lately */
function Waiting({ loads }: { loads: LoadChoices['loads'] }) {
  if (!loads.length) return null
  return (
    <div style={card}>
      <div style={title}>SHIPMENTS WITHOUT A NUMBER YET</div>
      <List heads={['SHIPPING REQUESTS', 'SERVICE PROVIDER', 'STATUS', '']}>
        {loads.map(l => (
          <tr key={l.id}>
            <td translate="no" style={cell}>
              {l.requests.join(', ')}
            </td>
            <td translate="no" style={cell}>
              {l.provider ?? '—'}
            </td>
            <td style={{ ...cell, color: STATUS[l.status][1] }}>{STATUS[l.status][0]}</td>
            <td style={cell}>
              <Link href={`/shipments/load/${l.id}`} style={{ color: '#129AF1' }}>
                OPEN
              </Link>
            </td>
          </tr>
        ))}
      </List>
    </div>
  )
}

const ACIDS = {
  ONE: 'These shippers can have one ACID for all of them: the mode is OCNS, with one consignee and the same country of origin. It is entered in STEP 4.',
  EACH: 'Each shipper needs an ACID of its own. It is entered in STEP 4.',
}

function Equipment({ m }: { m: NewLoad }) {
  return (
    <div style={card}>
      <div style={title}>EQUIPMENT</div>
      <EquipmentBoxes list={m.list} form={m.form} set={m.setQty} mode={m.filter.mode} />
      <FitAdvice requests={m.chosen} used={m.used} />
      {m.used.length > 0 && (
        <div style={{ ...dim, marginTop: 12 }}>
          <span>Behind the shipment number</span>:{' '}
          <span translate="no" style={{ fontWeight: 700, color: 'var(--byk-text)' }}>
            {written(m.used)}
          </span>
        </div>
      )}
    </div>
  )
}

function Submit({ m }: { m: NewLoad }) {
  const several = m.providers.length > 1
  const acids = acidsOf(m.chosen)
  return (
    <div style={card}>
      <div style={{ ...title, marginBottom: 8 }}>SERVICE PROVIDER</div>
      <div translate="no" style={{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)', marginBottom: 10 }}>
        {m.providers.join(', ') || '—'}
      </div>
      <Said
        text={
          several
            ? 'More than one service provider: after SUBMIT the Logistics Manager or Director compares them and assigns only one. Then you submit again and get the shipment number.'
            : 'One service provider: SUBMIT gives the shipment number.'
        }
      />
      {acids && <Said text={ACIDS[acids]} />}
      {several && (
        <Field label="NOTE">
          <Input value={m.note} maxLength={1000} onChange={e => m.setNote(e.target.value)} />
        </Field>
      )}
      <Problem text={m.why} />
      <div style={{ marginTop: 12 }}>
        <Btn disabled={m.busy || !m.used.length || !m.providers.length} onClick={() => void m.submit()}>
          {m.busy ? 'SAVING…' : 'SUBMIT'}
        </Btn>
      </div>
    </div>
  )
}

/** STEP 3: the Logistics team loads open shipping requests on a shipment, which then gets its number */
export default function NewLoad({ choices, first }: { choices: LoadChoices; first?: string }) {
  const m = useNewLoad(choices, first)
  return (
    <>
      <div style={card}>
        <div style={title}>OPEN SHIPPING REQUESTS</div>
        <Filters m={m} />
        {!choices.may && <Said text="Only the Logistics team creates shipments." />}
        {choices.may && !m.ready && (
          <Said text="Choose the flow, the mode of transport and the country of origin, then the shipping requests to load." />
        )}
        <OpenRequests requests={m.shown} chosen={m.chosen} toggle={choices.may && m.ready ? m.toggle : null} />
      </div>
      {m.chosen.length > 0 && <Equipment m={m} />}
      {m.chosen.length > 0 && <Submit m={m} />}
      <Waiting loads={choices.loads} />
    </>
  )
}
