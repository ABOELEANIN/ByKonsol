import type { MyMap } from '../useMyMap'
import { font, MOT_LABEL } from '../../lib/mapLib'
import { chip } from './StatusChips'

const SEARCH_HINT =
  'Search PO, SO, goods, ACID, UCR, reference, vessel, flight, container, B/L, external organization or port'
type Choice = readonly [value: string, name: string]
const DIRECTIONS: Choice[] = [
  ['', 'All'],
  ['IMPORT', 'Import'],
  ['EXPORT', 'Export'],
  ['LOCAL', 'Local'],
]
const MODES: Choice[] = [['', 'All'], ...Object.entries(MOT_LABEL)]

/** Search and filters; on a phone the search stands above one row of filters */
export function SearchRow({ m }: { m: MyMap }) {
  const { dir, setDir, mode, setMode, status, kpi, cxLayer, narrow, nFilters, clearFilters } = m
  return (
    <div
      style={{
        display: 'flex',
        ...(narrow
          ? { gap: 6, flexDirection: 'column', alignItems: 'stretch' }
          : { gap: 10, flexWrap: 'wrap', alignItems: 'center' }),
      }}
    >
      <SearchBox m={m} />
      <div
        className="byk-mm-scroll"
        style={narrow ? { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } : { display: 'contents' }}
      >
        <Segments label="Direction" value={dir} set={setDir} choices={DIRECTIONS} />
        <Segments label="Mode of transport" shown value={mode} set={setMode} choices={MODES} />
        <FiltersButton m={m} />
        {(nFilters > 0 || [kpi, status, dir, mode, cxLayer].some(Boolean)) && (
          <button type="button" onClick={clearFilters} style={{ ...chip(false, '#94A3B8'), flexShrink: 0 }}>
            Clear all
          </button>
        )}
      </div>
    </div>
  )
}

function FiltersButton({ m }: { m: MyMap }) {
  const { status, narrow, filtersOpen, setFiltersOpen, nFilters } = m
  return (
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
  )
}

function SearchBox({ m }: { m: MyMap }) {
  const { q, setQ, narrow } = m
  return (
    <div style={{ position: 'relative', flex: narrow ? '0 0 auto' : '1 1 360px', maxWidth: narrow ? undefined : 560 }}>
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
        aria-label="Search"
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
  )
}

type SegmentsProps = {
  label: string
  /** the label stands in front of the buttons; otherwise it is only read aloud */
  shown?: boolean
  value: string
  set: (v: string) => void
  choices: Choice[]
}
function Segments({ label, shown, value: cur, set, choices }: SegmentsProps) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        maxWidth: '100%',
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 7,
        padding: 2,
      }}
    >
      {shown && (
        <span style={{ alignSelf: 'center', padding: '0 8px', fontSize: 11, fontWeight: 600, color: 'var(--byk-sub)' }}>
          {label}
        </span>
      )}
      {choices.map(([val, name]) => (
        <button
          key={val || 'all'}
          type="button"
          aria-pressed={cur === val}
          onClick={() => set(val)}
          style={{
            padding: '5px 10px',
            minHeight: 36,
            fontFamily: font,
            fontSize: 12,
            cursor: 'pointer',
            border: 'none',
            borderRadius: 5,
            background: cur === val ? '#129AF1' : 'transparent',
            color: cur === val ? '#04111A' : 'var(--byk-sub)',
            fontWeight: cur === val ? 700 : 400,
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
