'use client'
// My MAP shipment card: journey progress, ETA countdown, customs & documents, cargo and parties, next step.
import { useState } from 'react'
import type { Ship, Carrier } from '../lib/mapLib'
import {
  STATUS,
  CAT,
  DIR_LABEL,
  MODE_LABEL,
  KIND_LABEL,
  DOC_LABEL,
  CX_STEP,
  catOf,
  nextStep,
  journeySteps,
  fmtDate,
  fmtNum,
  fmtSpan,
  font,
  mono,
} from '../lib/mapLib'

function Row({ k, v, monoV }: { k: string; v: React.ReactNode; monoV?: boolean }) {
  if (v == null || v === '' || v === '—') return null
  return (
    <div
      style={{ display: 'flex', gap: 10, padding: '4px 0', borderBottom: '1px dashed var(--byk-border)', fontSize: 12 }}
    >
      <span style={{ width: 118, flexShrink: 0, color: 'var(--byk-sub)' }}>{k}</span>
      <span
        translate="no"
        style={{ color: 'var(--byk-text)', fontFamily: monoV ? mono : font, wordBreak: 'break-word', minWidth: 0 }}
      >
        {v}
      </span>
    </div>
  )
}

const DOC_ICON: Record<string, { c: string; i: string }> = {
  OK: { c: '#22C55E', i: 'M5 12.5l4.5 4.5L19 7.5' },
  MISSING: { c: '#EF4444', i: 'M7 7l10 10M17 7L7 17' },
  PENDING: { c: '#94A3B8', i: 'M12 7v5l3 2' },
}

export default function ShipCard({
  s,
  carrier,
  isAdmin,
  now,
  onCarrier,
  tab: tab0,
}: {
  s: Ship
  carrier: Carrier | null
  isAdmin: boolean
  now: number
  onCarrier: (k: string) => void
  tab?: 'journey' | 'customs' | 'details'
}) {
  const [tab, setTab] = useState<'journey' | 'customs' | 'details'>(tab0 || (s.cx?.hold ? 'customs' : 'journey'))
  const st = STATUS[s.status] || { label: s.status, color: '#94A3B8' }
  const cat = CAT[catOf(s, now)]
  const steps = journeySteps(s)
  const at = steps.indexOf(s.status)
  // progress across the journey: steps done, plus the carrier's share of the sea / air / road leg
  const legShare =
    s.status === 'IN_TRANSIT' && carrier?.progress != null && carrier.state === 'UNDERWAY' ? carrier.progress : 0
  const pct = at < 0 ? 0 : Math.min(1, (at + legShare) / Math.max(1, steps.length - 1))
  const eta = s.eta ? Date.parse(s.eta) : NaN
  const arrived = ['ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED'].indexOf(s.status) >= 0
  const cx = s.cx
  const missing = (cx?.docs || []).filter(d => d.state === 'MISSING')
  const tabBtn = (k: typeof tab, label: string, badge?: number) => (
    <button
      type="button"
      onClick={() => setTab(k)}
      style={{
        flex: 1,
        padding: '7px 4px',
        border: 'none',
        borderBottom: `2px solid ${tab === k ? '#0EA5E9' : 'transparent'}`,
        background: 'transparent',
        cursor: 'pointer',
        fontFamily: font,
        fontSize: 12,
        fontWeight: tab === k ? 700 : 500,
        color: tab === k ? 'var(--byk-text)' : 'var(--byk-sub)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
      }}
    >
      <span>{label}</span>
      {badge ? (
        <span
          translate="no"
          style={{
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            background: '#EF4444',
            color: '#fff',
            fontSize: 10,
            fontWeight: 800,
            lineHeight: '16px',
            padding: '0 4px',
          }}
        >
          {badge}
        </span>
      ) : null}
    </button>
  )
  return (
    <div>
      {/* status, state and ETA countdown */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        <span
          style={{
            padding: '3px 9px',
            borderRadius: 999,
            background: st.color + '26',
            color: st.color,
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {st.label}
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '3px 9px',
            borderRadius: 999,
            border: `1px solid ${cat.color}`,
            color: cat.color,
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: cat.color }} />
          {cat.label}
        </span>
        {s.is_sample && (
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: '#F59E0B',
              border: '1px solid #F59E0B',
              borderRadius: 3,
              padding: '0 5px',
            }}
          >
            SAMPLE
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, marginBottom: 12 }}>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            background: 'var(--byk-bg)',
            border: '1px solid var(--byk-border)',
            borderRadius: 8,
            padding: '8px 10px',
          }}
        >
          <div style={{ fontSize: 10, color: 'var(--byk-sub)', letterSpacing: '0.06em' }}>ETA</div>
          <div translate="no" style={{ fontSize: 14, fontWeight: 800, color: 'var(--byk-text)' }}>
            {fmtDate(s.eta)}
          </div>
          {!isNaN(eta) && (
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: arrived || s.status === 'DELIVERED' ? '#22C55E' : eta < now ? '#EF4444' : '#0EA5E9',
                marginTop: 1,
              }}
            >
              {arrived ? (
                <span>Arrived</span>
              ) : eta < now ? (
                <>
                  <span>Late by</span> <span translate="no">{fmtSpan(now - eta)}</span>
                </>
              ) : (
                <>
                  <span>Arrives in</span> <span translate="no">{fmtSpan(eta - now)}</span>
                </>
              )}
            </div>
          )}
        </div>
        <div
          style={{
            flex: 1.3,
            minWidth: 0,
            background: 'var(--byk-bg)',
            border: '1px solid var(--byk-border)',
            borderRadius: 8,
            padding: '8px 10px',
          }}
        >
          <div style={{ fontSize: 10, color: 'var(--byk-sub)', letterSpacing: '0.06em' }}>NEXT STEP</div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: s.cx?.hold ? '#EF4444' : 'var(--byk-text)',
              lineHeight: 1.3,
              marginTop: 2,
            }}
          >
            {nextStep(s)}
          </div>
        </div>
      </div>

      {/* route strip with the journey progress */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 6 }}>
          <b translate="no" style={{ color: 'var(--byk-text)', fontFamily: mono }}>
            {s.origin_code || '—'}
          </b>
          <div style={{ flex: 1, position: 'relative', height: 6, borderRadius: 3, background: 'var(--byk-border)' }}>
            <div
              style={{
                position: 'absolute',
                insetInlineStart: 0,
                top: 0,
                bottom: 0,
                width: `${Math.round(pct * 100)}%`,
                borderRadius: 3,
                background: `linear-gradient(90deg, ${st.color}88, ${st.color})`,
                transition: 'width .6s ease',
              }}
            />
            <span
              style={{
                position: 'absolute',
                top: '50%',
                insetInlineStart: `calc(${Math.round(pct * 100)}% - 7px)`,
                width: 14,
                height: 14,
                marginTop: -7,
                borderRadius: '50%',
                background: '#fff',
                border: `3px solid ${st.color}`,
                boxShadow: '0 1px 4px rgba(0,0,0,.3)',
                transition: 'inset-inline-start .6s ease',
              }}
            />
          </div>
          <b translate="no" style={{ color: 'var(--byk-text)', fontFamily: mono }}>
            {s.dest_code || '—'}
          </b>
        </div>
        <div
          style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, color: 'var(--byk-sub)' }}
        >
          <span translate="no" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {s.origin}
          </span>
          <span
            translate="no"
            style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'end' }}
          >
            {s.dest}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', borderBottom: '1px solid var(--byk-border)', marginBottom: 10 }}>
        {tabBtn('journey', 'Journey')}
        {tabBtn('customs', 'Customs & documents', missing.length)}
        {tabBtn('details', 'Details')}
      </div>

      {tab === 'journey' && (
        <div>
          {steps.map((k, i) => {
            const done = at >= 0 && i < at,
              cur = i === at
            const c = cur ? st.color : done ? '#22C55E' : 'var(--byk-border)'
            return (
              <div key={k} style={{ display: 'flex', gap: 10, minHeight: 34 }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 16 }}>
                  <span
                    style={{
                      width: cur ? 14 : 10,
                      height: cur ? 14 : 10,
                      marginTop: cur ? 1 : 3,
                      borderRadius: '50%',
                      background: done || cur ? c : 'transparent',
                      border: `2px solid ${c}`,
                      boxShadow: cur ? `0 0 0 4px ${st.color}33` : 'none',
                      flexShrink: 0,
                    }}
                  />
                  {i < steps.length - 1 && (
                    <span
                      style={{ flex: 1, width: 2, background: done ? '#22C55E' : 'var(--byk-border)', margin: '2px 0' }}
                    />
                  )}
                </div>
                <div style={{ paddingBottom: 8, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: cur ? 800 : 600,
                      color: done || cur ? 'var(--byk-text)' : 'var(--byk-sub)',
                    }}
                  >
                    {STATUS[k].label}
                  </div>
                  {cur && (
                    <div style={{ fontSize: 11, color: 'var(--byk-sub)' }}>
                      <span>Since</span> <span translate="no">{fmtDate(s.status_at)}</span>
                      {s.place ? <span translate="no"> · {s.place}</span> : null}
                    </div>
                  )}
                  {k === 'IN_TRANSIT' && s.carrier_name && (
                    <button
                      type="button"
                      onClick={() => s.carrier_key && onCarrier(s.carrier_key)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        color: '#38BDF8',
                        cursor: 'pointer',
                        fontFamily: font,
                        fontSize: 11,
                        textAlign: 'start',
                      }}
                    >
                      <span>{s.carrier_kind ? KIND_LABEL[s.carrier_kind] : 'Carrier'}</span>{' '}
                      <span translate="no">
                        {s.carrier_name}
                        {s.voyage ? ` · ${s.voyage}` : ''}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {tab === 'customs' && (
        <div>
          {!cx && (
            <div style={{ fontSize: 12, color: 'var(--byk-sub)', padding: '6px 0' }}>
              No customs data for this shipment yet.
            </div>
          )}
          {cx && (
            <>
              {cx.hold && (
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-start',
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(239,68,68,.12)',
                    border: '1px solid rgba(239,68,68,.5)',
                    marginBottom: 10,
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#EF4444"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    style={{ flexShrink: 0, marginTop: 1 }}
                  >
                    <path d="M12 3l10 18H2zM12 10v5M12 18h.01" />
                  </svg>
                  <div style={{ fontSize: 12, color: 'var(--byk-text)' }}>
                    <b>Customs hold</b>
                    <div style={{ color: 'var(--byk-sub)' }}>
                      Documents are missing. Customs will not release the goods until they are uploaded.
                    </div>
                  </div>
                </div>
              )}
              {s.acid && <Row k="ACID" v={s.acid} monoV />}
              <Row k="Customs office" v={s.customs} />
              {/* customs steps */}
              <div style={{ display: 'flex', gap: 3, margin: '10px 0 4px' }}>
                {cx.steps.map((k, i) => (
                  <div
                    key={k}
                    title={CX_STEP[k] || k}
                    style={{
                      flex: 1,
                      height: 6,
                      borderRadius: 3,
                      background:
                        i < cx.step
                          ? '#22C55E'
                          : i === cx.step
                            ? cx.hold
                              ? '#EF4444'
                              : '#F59E0B'
                            : 'var(--byk-border)',
                    }}
                  />
                ))}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 10,
                  color: 'var(--byk-sub)',
                  marginBottom: 12,
                  gap: 4,
                }}
              >
                {cx.steps.map((k, i) => (
                  <span
                    key={k}
                    style={{
                      flex: 1,
                      textAlign: 'center',
                      fontWeight: i === cx.step ? 800 : 400,
                      color: i === cx.step ? 'var(--byk-text)' : undefined,
                    }}
                  >
                    {CX_STEP[k] || k}
                  </span>
                ))}
              </div>
              {/* documents */}
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  color: 'var(--byk-text)',
                  marginBottom: 4,
                }}
              >
                DOCUMENTS
              </div>
              {cx.docs.map(d => {
                const ic = DOC_ICON[d.state] || DOC_ICON.PENDING
                return (
                  <div
                    key={d.code}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '5px 0',
                      borderBottom: '1px dashed var(--byk-border)',
                      fontSize: 12,
                    }}
                  >
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: ic.c + '22',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke={ic.c}
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {d.state === 'PENDING' ? <circle cx="12" cy="12" r="8" strokeWidth={2.4} /> : null}
                        <path d={ic.i} />
                      </svg>
                    </span>
                    <span style={{ flex: 1, color: 'var(--byk-text)' }}>{DOC_LABEL[d.code] || d.code}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: ic.c }}>
                      {d.state === 'OK' ? 'Received' : d.state === 'MISSING' ? 'Missing' : 'Pending'}
                    </span>
                  </div>
                )
              })}
              {/* duties */}
              {s.direction === 'IMPORT' && (
                <div
                  style={{
                    marginTop: 12,
                    padding: 10,
                    borderRadius: 8,
                    background: 'var(--byk-bg)',
                    border: '1px solid var(--byk-border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--byk-text)' }}>
                      DUTIES AND TAXES
                    </span>
                    <span style={{ flex: 1 }} />
                    <span style={{ fontSize: 11, fontWeight: 700, color: cx.paid ? '#22C55E' : '#F59E0B' }}>
                      {cx.paid ? 'Paid' : 'Not paid yet'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', fontSize: 12, padding: '2px 0' }}>
                    <span style={{ flex: 1, color: 'var(--byk-sub)' }}>Customs duty</span>
                    <span translate="no" style={{ color: 'var(--byk-text)' }}>
                      {fmtNum(cx.duty_rate)}% · {fmtNum(cx.duty)} {cx.currency}
                    </span>
                  </div>
                  <div style={{ display: 'flex', fontSize: 12, padding: '2px 0' }}>
                    <span style={{ flex: 1, color: 'var(--byk-sub)' }}>VAT 14%</span>
                    <span translate="no" style={{ color: 'var(--byk-text)' }}>
                      {fmtNum(cx.vat)} {cx.currency}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: 13,
                      padding: '4px 0 0',
                      borderTop: '1px solid var(--byk-border)',
                      marginTop: 4,
                    }}
                  >
                    <b style={{ flex: 1, color: 'var(--byk-text)' }}>Total</b>
                    <b translate="no" style={{ color: 'var(--byk-text)' }}>
                      {fmtNum(cx.total)} {cx.currency}
                    </b>
                  </div>
                  {cx.sample && (
                    <div style={{ fontSize: 10, color: 'var(--byk-sub)', marginTop: 4 }}>
                      Estimate from the HS code and the goods value.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'details' && (
        <div>
          <Row k="Reference" v={s.reference} monoV />
          {isAdmin && <Row k="Organization" v={s.company} />}
          <Row k="Flow" v={`${s.module || ''} · ${DIR_LABEL[s.direction]} · ${MODE_LABEL[s.mode]}`} />
          <Row
            k={s.carrier_kind ? KIND_LABEL[s.carrier_kind] : 'Carrier'}
            v={
              s.carrier_name ? (
                <button
                  type="button"
                  onClick={() => s.carrier_key && onCarrier(s.carrier_key)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: '#38BDF8',
                    cursor: 'pointer',
                    fontFamily: font,
                    fontSize: 12,
                    textAlign: 'start',
                  }}
                >
                  {s.carrier_name}
                  {s.voyage ? ` · ${s.voyage}` : ''}
                </button>
              ) : null
            }
          />
          <Row k="Carrier / LSP" v={s.lsp} />
          <Row k="ETD" v={fmtDate(s.etd)} />
          <Row k="Shipper" v={s.shipper} />
          <Row k="Consignee" v={s.consignee} />
          <Row k="Goods" v={s.goods} />
          <Row k="HS code" v={s.hs_code} monoV />
          <Row k="Packages" v={s.packages != null ? fmtNum(s.packages) : null} />
          <Row k="Gross weight" v={s.gross_kg != null ? `${fmtNum(s.gross_kg)} kg` : null} />
          <Row k="Volume" v={s.cbm != null ? `${fmtNum(s.cbm, 1)} m³` : null} />
          <Row k="Incoterm" v={s.incoterm} />
          <Row k="Value" v={s.value != null ? `${fmtNum(s.value)} ${s.currency || ''}` : null} />
          <Row k={s.mode === 'AIR' ? 'AWB' : 'B/L'} v={s.bl_awb} monoV />
          <Row k="Containers" v={s.containers && s.containers.length ? s.containers.join(', ') : null} monoV />
        </div>
      )}

      {/* jump into the shipment's process */}
      <a
        href={s.shipment_id ? `/shipments/${s.shipment_id}` : '/shipments'}
        style={{
          marginTop: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
          padding: '8px 12px',
          borderRadius: 8,
          textDecoration: 'none',
          background: s.shipment_id ? '#0EA5E9' : 'transparent',
          color: s.shipment_id ? '#fff' : 'var(--byk-sub)',
          border: s.shipment_id ? 'none' : '1px solid var(--byk-border)',
          fontFamily: font,
          fontSize: 12,
          fontWeight: 700,
        }}
        title={s.shipment_id ? undefined : 'Sample shipments have no process steps yet'}
      >
        <span>{s.shipment_id ? 'Open its process step' : 'Open shipments'}</span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ transform: 'scaleX(var(--byk-flip, 1))' }}
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
      </a>
    </div>
  )
}
