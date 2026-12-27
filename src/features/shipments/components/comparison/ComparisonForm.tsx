'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn, Field, Input } from '@/shared/ui/kit'
import { decideComparison, mailComparison, sendComparison } from '../../data/shipments'
import {
  COMPARED_IN,
  countedFor,
  offerKey,
  selectedAtFirst,
  waits,
  withMail,
  type Comparison,
} from '../../lib/comparison'
import { font } from '../detail/look'
import { dim, nameOf, Said } from '../detail/TenderRates'
import { Decisions } from './Decisions'
import { OfferTable } from './OfferTable'

const card: React.CSSProperties = {
  ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 },
  ...{ padding: '20px 24px', marginBottom: 20 },
}
const title: React.CSSProperties = {
  ...{ fontFamily: font, fontWeight: 700, fontSize: 13, color: 'var(--byk-text)', marginBottom: 14 },
}
type Answer = { data: unknown; error: { message: string; code?: string } | null }

/** What the amounts were compared for */
function Basis({ comparison: c }: { comparison: Comparison }) {
  const size = countedFor(c)
  const converted = c.offers.some(o => o.currency !== COMPARED_IN)
  return (
    <div style={{ ...dim, display: 'grid', gap: 4, marginBottom: 14 }}>
      <span>
        <span>Services</span>: <span translate="no">{c.services.map(nameOf).join(', ')}</span>
      </span>
      {size && (
        <span>
          <span>Compared for</span>: <span>{size}</span>
        </span>
      )}
      <span>
        <span>Prices compared in</span> <span translate="no">{COMPARED_IN}</span>
      </span>
      {converted && c.rates_on && (
        <span>
          <span>Exchange rates of</span> <span translate="no">{c.rates_on}</span>
        </span>
      )}
      {c.missing.length > 0 && (
        <span>
          <span>No quote yet</span>: <span translate="no">{c.missing.join(', ')}</span>
        </span>
      )}
    </div>
  )
}

type SendProps = { comparison: Comparison; selected: string; busy: boolean; send: (note: string) => void }
function Send({ comparison: c, selected, busy, send }: SendProps) {
  const [note, setNote] = useState('')
  const offer = c.offers.find(o => offerKey(o) === selected)
  const early = waits(c, new Date())
  const needed = !!offer && !offer.rate
  return (
    <div style={{ marginTop: 18 }}>
      <Field label="WHY THIS OFFER" required={needed}>
        <Input value={note} maxLength={1000} onChange={e => setNote(e.target.value)} />
      </Field>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginTop: 12 }}>
        <Btn disabled={busy || early || !offer || (needed && !note.trim())} onClick={() => send(note)}>
          SEND FOR APPROVAL
        </Btn>
        <span role="status" style={dim}>
          {early
            ? 'Wait until every service provider has answered or the time to respond is over'
            : needed && 'This offer does not have the better rate: enter why you select it'}
        </span>
      </div>
    </div>
  )
}

/** THE COMPARISON (docs/adr/0042): the Logistics team selects an offer, the Logistics Manager or Director approves it */
export default function ComparisonForm({ comparison }: { comparison: Comparison }) {
  const [now, setNow] = useState(comparison)
  const [selected, setSelected] = useState(selectedAtFirst(comparison))
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const kept = async (answer: PromiseLike<Answer>, mail = false) => {
    setBusy(true)
    setWhy('')
    const { data, error } = await answer
    if (error) {
      setBusy(false)
      return setWhy(errorText(error))
    }
    // the notice stands in the app now; the e-mail to those who decide is on top of that
    const said = mail && (await mailComparison(now.id)) ? withMail(data as Comparison) : (data as Comparison)
    setBusy(false)
    setNow(said)
    setSelected(selectedAtFirst(said))
  }
  const send = (note: string) => {
    const [provider = '', carrier = ''] = selected.split(' ')
    void kept(
      sendComparison(createClient(), { p_tender: now.id, p_provider: provider, p_carrier: carrier, p_note: note }),
      true,
    )
  }
  const decide = (ok: boolean, note: string) =>
    void kept(decideComparison(createClient(), { p_comparison: now.history[0]?.id ?? '', p_ok: ok, p_note: note }))
  return (
    <>
      {why && (
        <div role="alert" style={{ fontFamily: font, fontSize: 13, color: '#EF4444', marginBottom: 14 }}>
          {why}
        </div>
      )}
      <div style={card}>
        <div style={title}>THE OFFERS</div>
        <Basis comparison={now} />
        {now.offers.length ? (
          <OfferTable comparison={now} selected={selected} pick={now.may ? setSelected : null} />
        ) : (
          <Said text="No quote yet" />
        )}
        {now.may && now.offers.length > 0 && <Send {...{ comparison: now, selected, busy, send }} />}
      </div>
      {now.history.length > 0 && (
        <div style={card}>
          <div style={title}>APPROVAL</div>
          <Decisions key={now.history[0]?.id} comparison={now} busy={busy} decide={decide} />
        </div>
      )}
    </>
  )
}
