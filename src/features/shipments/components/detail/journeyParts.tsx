'use client'
import { loadLabel, loadRule } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'
import {
  dayOf,
  kindOf,
  nameOfDetail,
  type Booking,
  type DetailForm,
  type DetailKey,
  type Journey,
} from '../../lib/journey'
import { box, Day, Field, grid, Moment, Shown } from './fields'
import { font } from './look'
import { head } from './Tick'

export const POINT: Record<string, string> = {
  OFC: 'ORIGIN FACILITY (OFC)',
  POL: 'PORT OF LOADING (POL)',
  POT: 'PORT OF TRANSIT (POT)',
  POD: 'PORT OF DISCHARGE (POD)',
  POF: 'PORT OF FILING (POF)',
  DFC: 'DESTINATION FACILITY (DFC)',
}
type Travel = Pick<Journey, 'mot' | 'category' | 'load' | 'route'>
type Of = Pick<Journey, 'fields' | 'now'>

export function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} style={{ marginBottom: 20 }}>
      <div style={{ ...head, marginBottom: 12 }}>{title}</div>
      {children}
    </section>
  )
}

/** How and where it travels, as THE MOVEMENT says */
export function RouteView({ of }: { of: Travel }) {
  return (
    <div className="byk-kpi" style={grid}>
      {of.category && (
        <Field shown label="MASTER CATEGORY">
          <span>
            <Shown value={of.category.code} /> <Shown value={of.category.name} words />
          </span>
        </Field>
      )}
      <Field shown label="MODE OF TRANSPORT (MOT)">
        <Shown value={of.mot ?? ''} />
      </Field>
      {of.load && (
        <Field shown label="LOAD TYPE">
          <Shown value={loadLabel(of.load)} words />
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <LoadSign load={of.load} size={40} />
            <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--byk-dim)' }}>{loadRule(of.load)}</span>
          </span>
        </Field>
      )}
      {of.route.map(r => (
        <Field shown key={r.point} label={POINT[r.point] ?? r.point}>
          <Shown value={r.place} />
        </Field>
      ))}
    </div>
  )
}

function DetailValue({ of, k }: { of: Of; k: DetailKey }) {
  const [kind, at] = [kindOf(of.fields, k), of.now[k]]
  if (kind === 'datetime-local') return <Moment at={at} />
  return kind === 'date' ? <Day at={dayOf(at)} /> : <Shown value={at || ''} />
}

export function DetailsView({ of, keys }: { of: Of; keys: DetailKey[] }) {
  return (
    <div className="byk-kpi" style={grid}>
      {keys.map(k => (
        <Field shown key={k} label={nameOfDetail(of.fields, k)}>
          <DetailValue of={of} k={k} />
        </Field>
      ))}
    </div>
  )
}

const needed = (f: Of['fields'], k: DetailKey) => [...f.need, ...f.answer_need].includes(k)

type BoxesProps = {
  of: Of
  keys: DetailKey[]
  form: DetailForm
  set: (k: keyof DetailForm, v: string) => void
  /** Marks the details that have to be filled in */
  must?: boolean
}
export function DetailBoxes({ of, keys, form, set, must }: BoxesProps) {
  return (
    <div style={grid}>
      {keys.map(k => (
        <Field key={k} label={nameOfDetail(of.fields, k) + (must && needed(of.fields, k) ? ' *' : '')}>
          <input
            type={kindOf(of.fields, k)}
            maxLength={kindOf(of.fields, k) === 'text' ? 200 : undefined}
            style={box}
            value={form[k] ?? ''}
            onChange={e => set(k, e.target.value)}
          />
        </Field>
      ))}
    </div>
  )
}

export function Words({ label, value, set }: { label: string; value?: string; set: (v: string) => void }) {
  return (
    <div style={{ marginTop: 16 }}>
      <Field label={label}>
        <textarea
          rows={2}
          maxLength={2000}
          style={{ ...box, resize: 'vertical' }}
          value={value ?? ''}
          onChange={e => set(e.target.value)}
        />
      </Field>
    </div>
  )
}

function Told({ label, text }: { label: string; text: string | null }) {
  if (!text) return null
  return (
    <div style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-text)', marginTop: 8 }}>
      <span style={{ color: 'var(--byk-dim)' }}>{label}</span>: <span translate="no">{text}</span>
    </div>
  )
}

const said = (b: Booking) => {
  if (!b.answered)
    return b.asked
      ? 'Waits until the service provider confirms'
      : 'Waits until the service provider fills in the details'
  if (!b.asked) return 'The details are filled in'
  return b.changed ? 'Answered with other details than requested' : 'The booking is confirmed'
}

/** Where the booking stands, with what both sides wrote */
export function Standing({ booking: b, of }: { booking: Booking; of: Of }) {
  const other = b.changed ? of.fields.show.filter(k => (b.asked?.[k] ?? null) !== of.now[k]) : []
  return (
    <div style={{ fontFamily: font, fontSize: 14, marginBottom: 6 }}>
      <div role="status" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
        <span style={{ fontWeight: 700, color: b.answered && !b.changed ? '#22C55E' : '#F97316' }}>{said(b)}</span>
        <Moment at={b.answered ?? b.sent} />
        {b.answered && !b.by_provider && <span style={{ color: 'var(--byk-dim)' }}>Entered by the Logistics team</span>}
        {b.mailed && !b.answered && <span style={{ color: 'var(--byk-dim)' }}>E-mail sent</span>}
      </div>
      <Told label="Note" text={b.note} />
      <Told label="Answer" text={b.remark} />
      {other.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ ...head, marginBottom: 12 }}>REQUESTED BEFORE</div>
          <DetailsView of={{ fields: of.fields, now: { ...of.now, ...b.asked } }} keys={other} />
        </div>
      )}
    </div>
  )
}

export const Wrong = ({ text }: { text: string }) =>
  text ? (
    <div role="alert" style={{ fontFamily: font, fontSize: 13, color: '#EF4444', margin: '14px 0' }}>
      {text}
    </div>
  ) : null
