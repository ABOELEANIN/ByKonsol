import type { Integrations } from './useIntegrations'
import { Btn, C, Empty, Td, Th, exo, mono } from '@/shared/ui/kit'
import { ctl, when } from './shared'
import type { Kind } from './types'

/** What the data sources have brought in. */
export function DataTab({ m }: { m: Integrations }) {
  return (
    <>
      <DataFilters m={m} />
      <DataTable m={m} />
    </>
  )
}

const DATA_COLS: Record<Kind, string[]> = {
  AVIATION: [
    'callsign',
    'flight_number',
    'aircraft_icao24',
    'aircraft_registration',
    'origin_country',
    'latitude',
    'longitude',
    'altitude_m',
    'speed_kmh',
    'heading_deg',
    'on_ground',
    'position_at',
  ],
  MARITIME: [
    'vessel_name',
    'imo',
    'mmsi',
    'flag',
    'vessel_type',
    'destination_port',
    'eta',
    'latitude',
    'longitude',
    'speed_knots',
    'navigation_status',
    'position_at',
  ],
  WEATHER: [
    'station_icao',
    'report_type',
    'observed_at',
    'flight_category',
    'temp_c',
    'wind_dir_deg',
    'wind_speed_kt',
    'visibility',
    'raw_text',
  ],
  AIRPORT: ['iata_code', 'icao_code', 'name', 'municipality', 'country_code', 'airport_type', 'latitude', 'longitude'],
}

function DataFilters({ m }: { m: Integrations }) {
  const { kind, setKind, dq, setDq, box, setBox, since, setSince, loadData } = m
  return (
    <div
      style={{
        padding: 12,
        borderBottom: `1px solid ${C.border}`,
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      {(['WEATHER', 'AVIATION', 'MARITIME', 'AIRPORT'] as Kind[]).map(k => (
        <Btn key={k} variant="ghost" color={kind === k ? C.blue : C.muted} onClick={() => setKind(k)}>
          {k === 'AVIATION'
            ? 'AIRCRAFT & FLIGHTS'
            : k === 'MARITIME'
              ? 'VESSELS'
              : k === 'AIRPORT'
                ? 'AIRPORTS'
                : 'AVIATION WEATHER'}
        </Btn>
      ))}
      <input
        aria-label="Search"
        placeholder={
          kind === 'MARITIME'
            ? 'Name, IMO, MMSI, port…'
            : kind === 'AVIATION'
              ? 'Flight, callsign, registration, airport…'
              : kind === 'AIRPORT'
                ? 'IATA, ICAO, name, city…'
                : 'ICAO station…'
        }
        value={dq}
        onChange={e => setDq(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') loadData()
        }}
        style={{ ...ctl, minWidth: 220 }}
      />
      {kind !== 'WEATHER' && (
        <input
          aria-label="Area"
          placeholder="Area: min lat, min lon, max lat, max lon"
          value={box}
          onChange={e => setBox(e.target.value)}
          style={{ ...ctl, minWidth: 260 }}
        />
      )}
      {kind !== 'AIRPORT' && (
        <input
          aria-label="Updated since"
          type="datetime-local"
          value={since}
          onChange={e => setSince(e.target.value)}
          style={ctl}
        />
      )}
      <Btn onClick={loadData}>SEARCH</Btn>
    </div>
  )
}

function DataTable({ m }: { m: Integrations }) {
  const { kind, rows, dataLoading } = m
  return (
    <>
      {' '}
      {dataLoading ? (
        <Empty>LOADING…</Empty>
      ) : rows.length === 0 ? (
        <Empty>NO RECORDS YET. SWITCH A PROVIDER ON AND RUN ITS SYNC</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {DATA_COLS[kind].map(c => (
                  <Th key={c}>{c.replace(/_/g, ' ').toUpperCase()}</Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id || r.record_key || r.ident || `${r.station_icao}-${r.report_type}` || i}>
                  {DATA_COLS[kind].map(c => (
                    <Td
                      key={c}
                      style={{
                        fontFamily: c === 'raw_text' || c === 'name' ? exo : mono,
                        fontSize: 12,
                        whiteSpace: c === 'raw_text' ? 'normal' : 'nowrap',
                      }}
                    >
                      {r[c] == null
                        ? ''
                        : /_at$|^eta$/.test(c)
                          ? when(r[c] as string)
                          : typeof r[c] === 'number'
                            ? Math.round(r[c] * 100) / 100
                            : String(r[c])}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
