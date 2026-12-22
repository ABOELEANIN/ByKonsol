'use client'
import type { MyMap } from './useMyMap'
import { font, lang } from '../lib/mapLib'

const SEARCH_HINT = 'Search ACID, reference, vessel, flight, container, B/L, external organization, port or goods'

export default function MapTop({ m }: { m: MyMap }) {
  const {
    companyName,
    liveData,
    err,
    q,
    setQ,
    dir,
    setDir,
    mode,
    setMode,
    status,
    company,
    setCompany,
    setSel,
    updated,
    narrow,
    fModule,
    setFModule,
    fPartner,
    setFPartner,
    fLsp,
    setFLsp,
    fPort,
    setFPort,
    kpi,
    setKpi,
    filtersOpen,
    setFiltersOpen,
    cxLayer,
    replayOn,
    admin,
    director,
    multi,
    compColor,
    kpiCounts,
    opts,
    nFilters,
    clearFilters,
    perCompany,
    anySample,
    chip,
    seg,
    statusChips,
  } = m
  return (
    <>
      {/* header */}
      <div
        style={{ display: 'flex', alignItems: narrow ? 'center' : 'flex-end', gap: narrow ? 8 : 16, flexWrap: 'wrap' }}
      >
        <div style={{ flex: narrow ? '1 1 200px' : '1 1 320px', minWidth: 0 }}>
          <div style={{ fontSize: 11, letterSpacing: '0.12em', color: '#38BDF8', fontWeight: 600 }}>OPERATIONS</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1
              style={{
                margin: 0,
                fontSize: narrow ? 20 : 24,
                fontWeight: 800,
                color: 'var(--byk-text)',
                letterSpacing: '0.02em',
              }}
            >
              MY MAP
            </h1>
            {director && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: '#A855F7',
                  border: '1px solid #A855F7',
                  borderRadius: 4,
                  padding: '2px 7px',
                }}
              >
                DIRECTOR VIEW
              </span>
            )}
            {anySample && (
              <span
                title="Sample data from the simulator. It is replaced by real shipments when you switch to real data."
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: '#F59E0B',
                  border: '1px solid #F59E0B',
                  borderRadius: 4,
                  padding: '2px 7px',
                }}
              >
                SAMPLE DATA
              </span>
            )}
            <span
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--byk-sub)' }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: replayOn ? '#FACC15' : err ? '#EF4444' : '#22C55E',
                  boxShadow: err || replayOn ? 'none' : '0 0 0 3px rgba(34,197,94,.2)',
                }}
              />
              {replayOn ? <span style={{ color: '#CA8A04', fontWeight: 700 }}>Replay</span> : err ? 'Offline' : 'Live'}
              {updated && !err && !replayOn ? (
                <span>
                  {' '}
                  ·{' '}
                  <span translate="no">
                    {updated.toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </span>
              ) : null}
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--byk-sub)', marginTop: 2, display: narrow ? 'none' : undefined }}>
            {director ? (
              <>
                <span>All shipments of your organizations on one map</span> ·{' '}
                <span translate="no">{liveData?.companies?.length || 0}</span> <span>organizations</span>
              </>
            ) : (
              <>Live position of your import and export shipments: vessels, flights, trucks, ports and customs</>
            )}
            {!admin && <span translate="no"> · {companyName}</span>}
          </div>
        </div>
        {admin && liveData?.companies && (
          <select
            value={company}
            onChange={e => {
              setCompany(e.target.value)
              setSel(null)
            }}
            aria-label="Organization"
            style={{
              background: 'var(--byk-surface)',
              color: 'var(--byk-text)',
              border: '1px solid var(--byk-border)',
              borderRadius: 6,
              padding: narrow ? '6px 8px' : '7px 10px',
              fontFamily: font,
              fontSize: narrow ? 12 : 13,
              maxWidth: '100%',
            }}
          >
            <option value="">All organizations</option>
            {liveData.companies.map(c => (
              <option key={c.id} value={c.id} translate="no">
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* KPI tiles: click one to show only those shipments */}
      <div
        className="byk-mm-scroll"
        style={
          narrow
            ? { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, flexShrink: 0 }
            : { display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0 }
        }
      >
        {(
          [
            ['IN_TRANSIT', 'In transit', '#38BDF8'],
            ['CUSTOMS', 'At customs', '#F59E0B'],
            ['DELAYED', 'Delayed', '#EF4444'],
            ['HOLD', 'Missing documents', '#F43F5E'],
            ['ARRIVING', 'Arriving in 7 days', '#22C55E'],
            ['DELIVERED_WEEK', 'Delivered this week', '#818CF8'],
          ] as [string, string, string][]
        ).map(([k, label, c]) => {
          const on = kpi === k
          return (
            <button
              key={k}
              type="button"
              onClick={() => setKpi(on ? '' : k)}
              aria-pressed={on}
              style={{
                flex: narrow ? undefined : '1 1 0',
                minWidth: 0,
                textAlign: 'start',
                cursor: 'pointer',
                fontFamily: font,
                borderRadius: 9,
                padding: narrow ? '6px 10px' : '8px 12px',
                border: `1px solid ${on ? c : 'var(--byk-border)'}`,
                background: on ? c + '1F' : 'var(--byk-surface)',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <span style={{ position: 'absolute', insetInlineStart: 0, top: 0, bottom: 0, width: 3, background: c }} />
              <div
                translate="no"
                style={{
                  fontSize: narrow ? 18 : 22,
                  fontWeight: 800,
                  color: (kpiCounts[k] || 0) > 0 && (k === 'DELAYED' || k === 'HOLD') ? c : 'var(--byk-text)',
                  lineHeight: 1.1,
                }}
              >
                {kpiCounts[k] || 0}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: on ? c : 'var(--byk-sub)',
                  fontWeight: on ? 700 : 500,
                  whiteSpace: narrow ? 'normal' : 'nowrap',
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {label}
              </div>
            </button>
          )
        })}
      </div>

      {/* director: every company at a glance */}
      {multi && perCompany.length > 1 && !narrow && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: 'var(--byk-sub)',
              marginInlineEnd: 4,
            }}
          >
            ORGANIZATIONS
          </span>
          {perCompany.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setCompany(r.id)
                setSel(null)
              }}
              title="Show only this organization"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '4px 10px',
                borderRadius: 999,
                border: '1px solid var(--byk-border)',
                background: 'var(--byk-surface)',
                cursor: 'pointer',
                fontFamily: font,
                fontSize: 12,
                color: 'var(--byk-text)',
              }}
            >
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: compColor[r.id] }} />
              <b translate="no">{r.name}</b>
              <span translate="no" style={{ color: 'var(--byk-sub)' }}>
                {r.n}
              </span>
              {r.transit > 0 && (
                <span style={{ color: '#38BDF8' }}>
                  ✈ <span translate="no">{r.transit}</span>
                </span>
              )}
              {r.customs > 0 && (
                <span style={{ color: '#F59E0B' }}>
                  🛡 <span translate="no">{r.customs}</span>
                </span>
              )}
              {r.delayed > 0 && (
                <span style={{ color: '#EF4444' }}>
                  ⚠ <span translate="no">{r.delayed}</span>
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* search + filters (on a phone: search, then one row that scrolls sideways) */}
      <div
        style={{
          display: 'flex',
          gap: narrow ? 6 : 10,
          flexWrap: narrow ? 'nowrap' : 'wrap',
          alignItems: 'center',
          ...(narrow ? { flexDirection: 'column', alignItems: 'stretch' } : {}),
        }}
      >
        <div
          style={{ position: 'relative', flex: narrow ? '0 0 auto' : '1 1 360px', maxWidth: narrow ? undefined : 560 }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--byk-sub)"
            strokeWidth={2}
            strokeLinecap="round"
            style={{ position: 'absolute', insetInlineStart: 11, top: '50%', transform: 'translateY(-50%)' }}
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            type="search"
            placeholder={narrow ? 'Search' : SEARCH_HINT}
            style={{
              width: '100%',
              background: 'var(--byk-surface)',
              color: 'var(--byk-text)',
              border: '1px solid var(--byk-border)',
              borderRadius: 8,
              padding: '9px 12px',
              paddingInlineStart: 34,
              fontFamily: font,
              fontSize: 13,
              outline: 'none',
            }}
          />
        </div>
        <div
          className="byk-mm-scroll"
          style={narrow ? { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } : { display: 'contents' }}
        >
          <div
            style={{
              display: 'inline-flex',
              flexShrink: 0,
              background: 'var(--byk-surface)',
              border: '1px solid var(--byk-border)',
              borderRadius: 7,
              padding: 2,
            }}
          >
            {seg('', dir, setDir, 'All')}
            {seg('IMPORT', dir, setDir, 'Import')}
            {seg('EXPORT', dir, setDir, 'Export')}
            {seg('LOCAL', dir, setDir, 'Local')}
          </div>
          <div
            style={{
              display: 'inline-flex',
              flexShrink: 0,
              background: 'var(--byk-surface)',
              border: '1px solid var(--byk-border)',
              borderRadius: 7,
              padding: 2,
            }}
          >
            {seg('', mode, setMode, 'All')}
            {seg('SEA', mode, setMode, 'Sea')}
            {seg('AIR', mode, setMode, 'Air')}
            {seg('LAND', mode, setMode, 'Land')}
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen(o => !o)}
            aria-expanded={filtersOpen}
            style={{
              ...chip(filtersOpen || nFilters > 0 || (narrow && !!status), '#0EA5E9'),
              flexShrink: 0,
              padding: '6px 11px',
            }}
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              strokeLinecap="round"
            >
              <path d="M3 5h18M6 12h12M10 19h4" />
            </svg>
            <span>Filters</span>
            {nFilters > 0 && <b translate="no">{nFilters}</b>}
          </button>
          {(nFilters > 0 || kpi || status || dir || mode || cxLayer) && (
            <button type="button" onClick={clearFilters} style={{ ...chip(false, '#94A3B8'), flexShrink: 0 }}>
              Clear all
            </button>
          )}
        </div>
      </div>
      {filtersOpen && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: narrow ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
            gap: 8,
            padding: 10,
            borderRadius: 9,
            border: '1px solid var(--byk-border)',
            background: 'var(--byk-surface)',
          }}
        >
          {narrow && (
            <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 6 }}>{statusChips}</div>
          )}
          {(
            [
              ['Module', fModule, setFModule, opts.mods.map(m => [m, m])],
              ['External organization', fPartner, setFPartner, opts.parts.map(m => [m, m])],
              ['Carrier / LSP', fLsp, setFLsp, opts.lsps.map(m => [m, m])],
              ['Port or customs', fPort, setFPort, opts.ports],
            ] as [string, string, (v: string) => void, [string, string][]][]
          ).map(([label, v, set, list]) => (
            <label key={label} style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
              <span style={{ fontSize: 11, color: 'var(--byk-sub)', fontWeight: 600 }}>{label}</span>
              <select
                value={v}
                onChange={e => set(e.target.value)}
                style={{
                  background: 'var(--byk-bg)',
                  color: 'var(--byk-text)',
                  border: `1px solid ${v ? '#0EA5E9' : 'var(--byk-border)'}`,
                  borderRadius: 6,
                  padding: '6px 8px',
                  fontFamily: font,
                  fontSize: 12,
                  minWidth: 0,
                }}
              >
                <option value="">All</option>
                {list.map(([k, l]) => (
                  <option key={k} value={k} translate="no">
                    {l}
                    {l !== k ? ` (${k})` : ''}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      {!narrow && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{statusChips}</div>}

      {err && <div style={{ color: '#EF4444', fontSize: 13 }}>{err}</div>}
    </>
  )
}
