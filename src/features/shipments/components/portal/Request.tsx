'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { submitQuote } from '../../data/shipments'
import { missing, quoteOf, type MyTender, type QuoteForm } from '../../lib/quote'
import { Moment } from '../detail/fields'
import { font } from '../detail/look'
import { Offers } from '../detail/Offers'
import { Said } from '../detail/TenderRates'
import { CarrierBoxes, QuoteHead } from './QuoteBoxes'
import { RequestFacts } from './RequestFacts'

const card: React.CSSProperties = {
  ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 },
  ...{ padding: '20px 24px', marginBottom: 20 },
}
const title: React.CSSProperties = {
  ...{ fontFamily: font, fontWeight: 700, fontSize: 13, color: 'var(--byk-text)', marginBottom: 14 },
}

function Quote({ request: r, onSent }: { request: MyTender; onSent: (now: MyTender) => void }) {
  const [form, setForm] = useState<QuoteForm>({})
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const left = missing(r, form).length
  const props = { form, set: (k: string, v: string) => setForm(f => ({ ...f, [k]: v })) }
  const send = async () => {
    setBusy(true)
    const { data, error } = await submitQuote(createClient(), { p_tender: r.id, p: quoteOf(r, form) })
    setBusy(false)
    if (error) return setWhy(errorText(error))
    onSent(data as MyTender)
  }
  return (
    <div style={card}>
      <div style={title}>YOUR QUOTE</div>
      <Said
        text={
          r.choice === 'LOGISTICS'
            ? 'The Logistics team prefers these carriers: offer one or more of them.'
            : 'Select up to 3 of the approved carriers.'
        }
      />
      <QuoteHead {...props} />
      <CarrierBoxes request={r} {...props} />
      {why && (
        <div role="alert" style={{ fontFamily: font, fontSize: 13, color: '#EF4444', marginTop: 14 }}>
          {why}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginTop: 20 }}>
        <Btn disabled={busy || left > 0} onClick={send}>
          {busy ? 'SENDING…' : 'SUBMIT THE QUOTE'}
        </Btn>
        <span role="status" style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-dim)' }}>
          {left > 0
            ? `Fill in every field to submit. Fields still empty: ${left}`
            : 'Everything is filled in. A quote is submitted once and cannot be changed.'}
        </span>
      </div>
    </div>
  )
}

function Sent({ request: r }: { request: MyTender }) {
  return (
    <div style={card}>
      <div style={title}>YOUR QUOTE</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontFamily: font, fontSize: 14 }}>
        <span style={{ color: '#22C55E' }}>Quote sent</span>
        <span translate="no">{r.ref}</span>
        <Moment at={r.answered} />
        {r.late && <span style={{ color: '#F97316' }}>After the time to respond</span>}
      </div>
      {r.result && (
        <div role="status" style={{ fontFamily: font, fontSize: 14, fontWeight: 700, marginTop: 10 }}>
          {r.result.approved ? (
            <span style={{ color: '#22C55E' }}>
              <span>Your quote was approved</span> <span translate="no">{r.result.carrier}</span>
            </span>
          ) : (
            <span style={{ color: 'var(--byk-dim)' }}>Your quote was not selected</span>
          )}
        </div>
      )}
      <Offers offers={r.offers} />
    </div>
  )
}

/** One request for a spot quote in the portal of a service provider (docs/adr/0040) */
export default function Request({ request }: { request: MyTender }) {
  const [now, setNow] = useState(request)
  return (
    <>
      <div style={card}>
        <div style={title}>REQUEST FOR A SPOT QUOTE</div>
        <RequestFacts request={now} />
      </div>
      {now.answered && <Sent request={now} />}
      {!now.answered && now.open && <Quote request={now} onSent={setNow} />}
      {!now.answered && !now.open && <Said text="This request is closed." />}
    </>
  )
}
