'use client'
import type { MyMap } from './useMyMap'
import { KIND_COLOR, CAT, CAT_ORDER, font, lang } from '../lib/mapLib'
import { ReplayBar } from './Replay'
import { PLACE_COLOR, FLOW_COLOR } from '../lib/map-helpers'
import { CloseUpPanel } from './CloseUpPanel'
import { Details } from './details/Details'
import { usePlaceNames } from '../lib/placeNames'

export default function MapOverlays({ m }: { m: MyMap }) {
  const {
    liveData,
    q,
    setQ,
    sel,
    setSel,
    listOpen,
    view,
    w3Ready,
    note,
    flows,
    full,
    setCloseUp,
    cargoSel,
    setCargoSel,
    narrow,
    sheetMin,
    setSheetMin,
    legendOpen,
    setLegendOpen,
    replayOn,
    rp,
    rHours,
    setRHours,
    rSpeed,
    setRSpeed,
    rPlaying,
    setRPlaying,
    rt,
    rLoading,
    rErr,
    data,
    nowMs,
    admin,
    byCompany,
    compColor,
    w3Ref,
    portInfo,
    setPortInfo,
    setPortCu,
    home,
    replayT,
    replayPlay,
    toggleReplay,
    selShips,
    selCarrier,
    selPlace,
    flyTo,
    openCloseUp,
    exitCloseUp,
    cuShips,
    cuColor,
    cuCarrier,
    cuPlace,
    cuSpec,
    inCloseUp,
    focusShip,
  } = m
  const tp = usePlaceNames()
  return (
    <>
      {view === '3D' &&
        w3Ready &&
        portInfo &&
        !inCloseUp &&
        (() => {
          const { p, d } = portInfo
          const KN: Record<string, [string, string]> = {
            S: ['Sea port', '#1D4ED8'],
            A: ['Airport', '#16A34A'],
            D: ['Dry port', '#64748B'],
            W: ['Inland waterway', '#0891B2'],
            M: ['Multimodal terminal', '#7C3AED'],
            B: ['Border crossing', '#B91C1C'],
          }
          const TY: Record<string, string> = {
            Seaport: 'Sea port',
            'ICD / multimodal': 'Multimodal terminal',
            Airport: 'Airport',
            'River / lake port': 'Inland waterway',
            'Express hub': 'Express hub',
            'Road border': 'Road border',
            'Road border (local code)': 'Road border',
            'Seaplane base': 'Seaplane base',
            'Border crossing': 'Border crossing',
            Heliport: 'Heliport',
            'Road & rail border': 'Road & rail border',
            'Road & rail border (local code)': 'Road & rail border',
            'Dry port / ICD': 'Dry port',
            'Rail border': 'Rail border',
          }
          const SZ: Record<string, string> = {
            Large: 'Large',
            Medium: 'Medium',
            Small: 'Small',
            'Very Small': 'Very small',
            large_airport: 'Large',
            medium_airport: 'Medium',
            small_airport: 'Small',
          }
          const SV: Record<string, string> = {
            fcl: 'Full containers (FCL)',
            lcl: 'Groupage (LCL)',
            afr: 'Air freight',
            ftl: 'Full truck loads (FTL)',
            rfc: 'Reefer containers',
          }
          const [kn, kc] = KN[p.kind] || KN.M
          const la = d && d.lat != null ? d.lat : p.lat,
            lo = d && d.lon != null ? d.lon : p.lon
          const cc = d?.cc || home?.cc || ''
          let cn = d && d.country ? String(d.country) : ''
          try {
            if (cc) cn = new Intl.DisplayNames([lang()], { type: 'region' }).of(cc) || cn
          } catch {
            /* keep the stored name */
          }
          const types =
            d && d.types
              ? Array.from(
                  new Set(
                    String(d.types)
                      .split('; ')
                      .map(t => TY[t])
                      .filter(Boolean),
                  ),
                )
              : []
          const svc = d && Array.isArray(d.svc) ? (d.svc as string[]).map(k => SV[k]).filter(Boolean) : []
          const row = (k: string, v: string, noTr?: boolean) => (
            <div key={k} style={{ display: 'flex', gap: 10, padding: '4px 0', borderTop: '1px solid #F1F5F9' }}>
              <span style={{ flex: '0 0 92px', color: '#64748B', fontSize: 11.5 }}>{k}</span>
              <span
                translate={noTr ? 'no' : undefined}
                style={{
                  flex: 1,
                  minWidth: 0,
                  color: '#0F172A',
                  fontSize: 12.5,
                  fontWeight: 600,
                  overflowWrap: 'anywhere',
                }}
              >
                {noTr ? <bdi>{v}</bdi> : v}
              </span>
            </div>
          )
          const close = () => {
            setPortInfo(null)
            w3Ref.current?.markPort(null)
          }
          return (
            <div
              style={{
                position: 'absolute',
                zIndex: 1001,
                ...(narrow ? { left: 10, right: 10, bottom: 10 } : { top: 56, insetInlineEnd: 12, width: 300 }),
                background: '#fff',
                borderRadius: 10,
                boxShadow: '0 6px 24px rgba(15,23,42,.25)',
                fontFamily: font,
                padding: '10px 12px 12px',
                maxHeight: narrow ? '55%' : 'calc(100% - 80px)',
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <span
                  style={{
                    marginTop: 3,
                    width: 12,
                    height: 12,
                    borderRadius: '50%',
                    background: kc,
                    border: '2px solid #fff',
                    boxShadow: '0 0 0 1px ' + kc,
                    flex: '0 0 auto',
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '.06em',
                      textTransform: 'uppercase',
                      color: kc,
                    }}
                  >
                    {kn}
                  </div>
                  <div translate="no" style={{ fontSize: 15, fontWeight: 700, color: '#0F172A', lineHeight: 1.25 }}>
                    {tp(cc, (d && d.name) || p.name)}
                  </div>
                  {p.nb && (
                    <div translate="no" style={{ fontSize: 12, fontWeight: 700, color: '#B91C1C', marginTop: 2 }}>
                      {p.code + ' ⇄ ' + (p.nb.code || p.nb.cc)}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  title="Close"
                  onClick={close}
                  style={{
                    border: 'none',
                    background: '#F1F5F9',
                    borderRadius: 6,
                    width: 26,
                    height: 26,
                    cursor: 'pointer',
                    color: '#475569',
                    fontSize: 16,
                    lineHeight: '26px',
                    padding: 0,
                  }}
                >
                  ×
                </button>
              </div>
              <div style={{ marginTop: 8 }}>
                {d && d.unl && row('UN/LOCODE', d.unl, true)}
                {!d && p.kind !== 'A' && row('UN/LOCODE', p.code, true)}
                {(d ? d.iata : p.kind === 'A' ? p.code : null) && row('IATA code', (d ? d.iata : p.code) || '', true)}
                {d && d.icao && row('ICAO code', d.icao, true)}
                {cn && row('Country', cn + (cc ? ' (' + cc + ')' : ''), true)}
                {d && d.city && row('City', tp(cc, d.city), true)}
                {types.length > 0 && row('Functions', types.join(' · '))}
                {d && d.size && SZ[d.size] && row('Size', SZ[d.size])}
                {svc.length > 0 && row('Handles', svc.join(' · '))}
                {la != null &&
                  lo != null &&
                  row(
                    'Coordinates',
                    `${Math.abs(la).toFixed(4)}° ${la >= 0 ? 'N' : 'S'}, ${Math.abs(lo).toFixed(4)}° ${lo >= 0 ? 'E' : 'W'}`,
                    true,
                  )}
                {!d && <div style={{ padding: '6px 0', color: '#64748B', fontSize: 12 }}>Loading…</div>}
                {p.nb &&
                  (() => {
                    const q = p.nb,
                      e = portInfo.d2 || null
                    const qcc = (e && e.cc) || q.cc
                    let qcn = e && e.country ? String(e.country) : ''
                    try {
                      if (qcc) qcn = new Intl.DisplayNames([lang()], { type: 'region' }).of(qcc) || qcn
                    } catch {
                      /* keep the stored name */
                    }
                    const qt =
                      e && e.types
                        ? Array.from(
                            new Set(
                              String(e.types)
                                .split('; ')
                                .map(t => TY[t])
                                .filter(Boolean),
                            ),
                          )
                        : []
                    const qla = e && e.lat != null ? Number(e.lat) : null,
                      qlo = e && e.lon != null ? Number(e.lon) : null
                    return (
                      <div style={{ marginTop: 10, paddingTop: 8, borderTop: '2px solid #FCA5A5' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 4 }}>
                          <span
                            style={{
                              marginTop: 3,
                              width: 12,
                              height: 12,
                              borderRadius: '50%',
                              background: '#7F1D1D',
                              border: '2px solid #fff',
                              boxShadow: '0 0 0 1px #7F1D1D',
                              flex: '0 0 auto',
                            }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                letterSpacing: '.06em',
                                textTransform: 'uppercase',
                                color: '#7F1D1D',
                              }}
                            >
                              {kn}
                            </div>
                            <div
                              translate="no"
                              style={{ fontSize: 14, fontWeight: 700, color: '#0F172A', lineHeight: 1.25 }}
                            >
                              {q.code ? tp(q.cc, (e && e.name) || q.name || q.cc) : qcn || q.name || q.cc}
                            </div>
                          </div>
                        </div>
                        {q.code && row('UN/LOCODE', (e && e.unl) || q.code, true)}
                        {qcn && row('Country', qcn + ' (' + qcc + ')', true)}
                        {e && e.city && row('City', tp(qcc, e.city), true)}
                        {qt.length > 0 && row('Functions', qt.join(' · '))}
                        {qla != null &&
                          qlo != null &&
                          row(
                            'Coordinates',
                            Math.abs(qla).toFixed(4) +
                              '° ' +
                              (qla >= 0 ? 'N' : 'S') +
                              ', ' +
                              Math.abs(qlo).toFixed(4) +
                              '° ' +
                              (qlo >= 0 ? 'E' : 'W'),
                            true,
                          )}
                        {q.code && !e && row('', 'Loading…')}
                      </div>
                    )
                  })()}
              </div>
              {la != null && lo != null && (
                <button
                  type="button"
                  onClick={() => {
                    setPortCu({
                      code: p.code,
                      unl: (d && d.unl) || p.code,
                      kind:
                        p.kind === 'S' || p.kind === 'W'
                          ? 'PORT'
                          : p.kind === 'A'
                            ? 'AIRPORT'
                            : p.kind === 'B'
                              ? 'CUSTOMS'
                              : 'WAREHOUSE',
                      name: (d && d.name) || p.name,
                      twin: p.nb
                        ? [
                            'TWIN',
                            (d && d.cc) || '',
                            p.nb.cc,
                            (portInfo.d2 && portInfo.d2.name) || p.nb.name || p.nb.cc,
                            p.nb.code || '',
                          ].join('|')
                        : undefined,
                    })
                    setCargoSel(null)
                    setCloseUp({ type: 'place', key: 'pin:' + p.code })
                  }}
                  style={{
                    marginTop: 10,
                    width: '100%',
                    border: 'none',
                    borderRadius: 8,
                    padding: '8px 10px',
                    cursor: 'pointer',
                    fontFamily: font,
                    fontSize: 12,
                    fontWeight: 700,
                    background: '#0EA5E9',
                    color: '#fff',
                  }}
                >
                  Zoom in here
                </button>
              )}
            </div>
          )
        })()}

      {view === '3D' && w3Ready && home && !inCloseUp && !sel && !replayOn && !narrow && (
        <div
          style={{
            position: 'absolute',
            zIndex: 999,
            bottom: 24,
            insetInlineStart: narrow ? 10 : listOpen ? 312 : 56,
            display: 'flex',
            flexWrap: 'wrap',
            gap: '4px 10px',
            maxWidth: narrow ? 'calc(100% - 20px)' : 420,
            background: 'rgba(255,255,255,.9)',
            color: '#334155',
            borderRadius: 8,
            padding: '6px 10px',
            fontSize: 11,
            fontWeight: 600,
            boxShadow: '0 2px 8px rgba(0,0,0,.15)',
            pointerEvents: 'none',
          }}
        >
          {(
            [
              ['S', '#1D4ED8', 'Sea port'],
              ['A', '#16A34A', 'Airport'],
              ['D', '#FFFFFF', 'Dry port'],
              ['W', '#0891B2', 'Inland waterway'],
              ['B', '#B91C1C', 'Border crossing'],
              ['M', '#7C3AED', 'Multimodal terminal'],
            ] as const
          )
            .filter(([k]) => home.ports.some(p => p.kind === k))
            .map(([k, c, t]) => (
              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: c,
                    border: '1.5px solid #fff',
                    boxShadow: '0 0 0 1px ' + (c === '#FFFFFF' ? '#64748B' : c),
                  }}
                />
                {t}
              </span>
            ))}
        </div>
      )}
      {view === '3D' && w3Ready && !narrow && (!sel || inCloseUp || selCarrier || selPlace) && (
        <div
          style={{
            position: 'absolute',
            zIndex: 999,
            ...(sel && !inCloseUp
              ? { top: 10, insetInlineStart: listOpen ? 312 : 56 }
              : { bottom: 24, insetInlineEnd: inCloseUp ? 382 : 12 }),
            background: 'rgba(255,255,255,.88)',
            color: '#334155',
            borderRadius: 6,
            padding: '4px 9px',
            fontSize: 11,
            pointerEvents: 'none',
            maxWidth: 380,
          }}
        >
          {inCloseUp
            ? 'Drag to turn, scroll to zoom, click a cargo unit to see its details'
            : sel
              ? 'Double-click it or keep zooming in for a close-up'
              : home
                ? 'Drag to move, right-drag to tilt and turn, scroll to zoom, double-click a pin for its details'
                : 'Drag to move, right-drag to tilt and turn, scroll to zoom'}
        </div>
      )}
      {inCloseUp && cuSpec && (
        <div
          style={{
            position: 'absolute',
            zIndex: 1000,
            top: 10,
            insetInlineStart: narrow ? 10 : 12,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            maxWidth: narrow ? 'calc(100% - 64px)' : 'calc(100% - 420px)',
          }}
        >
          <button
            type="button"
            onClick={exitCloseUp}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              border: 'none',
              borderRadius: 8,
              padding: '7px 12px',
              cursor: 'pointer',
              fontFamily: font,
              fontSize: 12,
              fontWeight: 700,
              background: '#0EA5E9',
              color: '#fff',
              boxShadow: '0 2px 8px rgba(0,0,0,.25)',
            }}
          >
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
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Back to map
          </button>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(255,255,255,.92)',
              borderRadius: 8,
              padding: '6px 11px',
              boxShadow: '0 2px 8px rgba(0,0,0,.2)',
              color: '#0F172A',
              fontSize: 13,
            }}
          >
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: '#0EA5E9' }}>CLOSE-UP</span>
            <b
              translate="no"
              style={{
                maxWidth: narrow ? 'calc(100vw - 190px)' : undefined,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {cuSpec.name}
            </b>
          </span>
        </div>
      )}
      {full && (
        <div
          style={
            narrow
              ? { position: 'absolute', zIndex: 1000, top: 10, insetInlineStart: 10, width: 'calc(100% - 170px)' }
              : {
                  position: 'absolute',
                  zIndex: 1000,
                  top: 10,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 'min(420px, calc(100% - 360px))',
                  minWidth: 200,
                }
          }
        >
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            type="search"
            aria-label="Search"
            placeholder="Search ACID, reference, vessel, flight, container, B/L, external organization, port or goods"
            style={{
              width: '100%',
              background: 'rgba(255,255,255,.95)',
              color: '#0F172A',
              border: 'none',
              borderRadius: 8,
              padding: '8px 12px',
              fontFamily: font,
              fontSize: 13,
              outline: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,.25)',
            }}
          />
        </div>
      )}
      {note && (
        <div
          style={{
            position: 'absolute',
            zIndex: 1000,
            top: 46,
            insetInlineStart: narrow ? 10 : listOpen ? 312 : 12,
            background: '#FEF3C7',
            color: '#92400E',
            borderRadius: 6,
            padding: '5px 10px',
            fontSize: 12,
          }}
        >
          {note}
        </div>
      )}

      {/* legend */}
      {narrow && !inCloseUp && !sel && (
        <button
          type="button"
          onClick={() => setLegendOpen(o => !o)}
          aria-pressed={legendOpen}
          style={{
            position: 'absolute',
            zIndex: 1000,
            bottom: 10,
            insetInlineStart: 10,
            border: 'none',
            borderRadius: 8,
            padding: '6px 10px',
            cursor: 'pointer',
            fontFamily: font,
            fontSize: 12,
            fontWeight: 700,
            background: legendOpen ? '#0EA5E9' : 'rgba(255,255,255,.92)',
            color: legendOpen ? '#fff' : '#1E293B',
            boxShadow: '0 2px 8px rgba(0,0,0,.2)',
          }}
        >
          Legend
        </button>
      )}
      {!inCloseUp && (!narrow || (legendOpen && !sel)) && !(narrow && replayOn) && (
        <div
          style={{
            position: 'absolute',
            zIndex: 999,
            bottom: narrow ? 46 : replayOn ? 112 : 24,
            insetInlineStart: narrow ? 10 : listOpen ? 312 : 12,
            background: 'rgba(6,8,13,.78)',
            color: '#CBD5E1',
            borderRadius: 8,
            padding: '7px 10px',
            fontSize: 11,
            display: 'flex',
            gap: 10,
            rowGap: 5,
            flexWrap: 'wrap',
            maxWidth: narrow ? 'calc(100% - 20px)' : 460,
            maxHeight: narrow ? '55%' : undefined,
            overflowY: narrow ? 'auto' : undefined,
            pointerEvents: narrow ? 'auto' : 'none',
          }}
        >
          {flows &&
            [
              ['IMPORT', FLOW_COLOR.IMPORT, 'Import (inbound)'],
              ['EXPORT', FLOW_COLOR.EXPORT, 'Export (outbound)'],
              ['LOCAL', FLOW_COLOR.LOCAL, 'Local'],
              ['MIXED', FLOW_COLOR.MIXED, 'Import + export'],
            ].map(([k, c, l]) => (
              <span key={'f' + k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 16, height: 3, borderRadius: 2, background: c }} />
                <span style={{ color: c, fontSize: 10, marginInlineStart: -2 }}>▶</span>
                {l}
              </span>
            ))}
          {flows && <span style={{ flexBasis: '100%', height: 0 }} />}
          {!byCompany &&
            CAT_ORDER.map(k => (
              <span key={'c' + k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', border: `2px solid ${CAT[k].color}` }} />
                {CAT[k].label}
              </span>
            ))}
          {byCompany &&
            (liveData?.companies || []).map(c => (
              <span key={'k' + c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', border: `2px solid ${compColor[c.id]}` }} />
                <span translate="no">{c.name}</span>
              </span>
            ))}
          {replayOn && (
            <>
              <span style={{ flexBasis: '100%', height: 0 }} />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 16, height: 3, borderRadius: 2, background: '#FACC15' }} />
                Actual track
              </span>
            </>
          )}
          {narrow && view === '3D' && home && (
            <>
              <span style={{ flexBasis: '100%', height: 0 }} />
              {(
                [
                  ['S', '#1D4ED8', 'Sea port'],
                  ['A', '#16A34A', 'Airport'],
                  ['D', '#FFFFFF', 'Dry port'],
                  ['W', '#0891B2', 'Inland waterway'],
                  ['B', '#B91C1C', 'Border crossing'],
                  ['M', '#7C3AED', 'Multimodal terminal'],
                ] as const
              )
                .filter(([k]) => home.ports.some(p => p.kind === k))
                .map(([k, pc, t]) => (
                  <span key={'p' + k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: pc,
                        border: '1.5px solid #fff',
                      }}
                    />
                    {t}
                  </span>
                ))}
            </>
          )}
          <span style={{ flexBasis: '100%', height: 0 }} />
          {[
            ['VESSEL', KIND_COLOR.VESSEL, 'Vessel'],
            ['FLIGHT', KIND_COLOR.FLIGHT, 'Flight'],
            ['TRUCK', KIND_COLOR.TRUCK, 'Truck'],
            ['PORT', PLACE_COLOR.PORT, 'Port / airport'],
            ['CUSTOMS', PLACE_COLOR.CUSTOMS, 'Customs'],
            ['SITE', PLACE_COLOR.SITE, 'Site'],
          ].map(([k, c, l]) => (
            <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: c }} />
              {l}
            </span>
          ))}
        </div>
      )}

      {replayOn && !inCloseUp && (
        <ReplayBar
          rp={rp}
          t={rt}
          playing={rPlaying}
          hours={rHours}
          speed={rSpeed}
          loading={rLoading}
          err={rErr}
          narrow={narrow}
          pad={{ start: listOpen ? 300 : 0, end: sel ? 362 : 0 }}
          onT={x => {
            setRPlaying(false)
            replayT(x)
          }}
          onPlay={replayPlay}
          onHours={setRHours}
          onSpeed={setRSpeed}
          onClose={toggleReplay}
        />
      )}
      {/* detail panel */}
      {inCloseUp && (
        <CloseUpPanel
          carrier={cuCarrier}
          place={cuPlace}
          ships={cuShips}
          colors={cuColor}
          cargoSel={cargoSel}
          isAdmin={admin}
          now={nowMs}
          onSel={r => setCargoSel(r)}
          onBack={exitCloseUp}
          narrow={narrow}
          min={sheetMin}
          onMin={setSheetMin}
        />
      )}
      {!inCloseUp && sel && (selShips.length > 0 || selCarrier || selPlace) && (
        <Details
          key={sel.type + (sel.type === 'ship' ? sel.id : sel.key)}
          sel={sel}
          ships={selShips}
          carrier={selCarrier}
          place={selPlace}
          isAdmin={admin}
          now={nowMs}
          findCarrier={k => data?.carriers.find(x => x.key === k) || null}
          narrow={narrow}
          min={sheetMin}
          onMin={setSheetMin}
          onCloseUp={view === '3D' && w3Ready ? () => openCloseUp(sel) : undefined}
          onClose={() => setSel(null)}
          onShip={focusShip}
          onCarrier={k => {
            const c = data?.carriers.find(x => x.key === k)
            setSel({ type: 'carrier', key: k })
            if (c) flyTo(c.lat, c.lon, 6)
          }}
        />
      )}
    </>
  )
}
