'use client'
// My MAP: live world map of the company's shipments (vessels, flights, trucks, ports and customs).
import { font } from '../lib/mapLib'
import { useMyMap } from './useMyMap'
import { useFullOnFirstClick } from './useFullOnFirstClick'
import MapTop from './MapTop'
import MapStage from './MapStage'

type Props = { isAdmin: boolean; companyName: string; startFull?: boolean }

export default function MyMapClient(props: Props) {
  const m = useMyMap(props)
  useFullOnFirstClick(!!props.startFull)
  const { narrow } = m
  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        padding: narrow ? '10px 10px 8px' : '18px 22px 16px',
        gap: narrow ? 8 : 12,
        minHeight: 0,
        minWidth: 0,
        fontFamily: font,
      }}
    >
      <style>{`@keyframes bykPulse{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.9);opacity:0}}
        .byk-mm{background:transparent;border:none}
        .byk-mapwrap .leaflet-container{background:#0B1220;font-family:${font}}
        .byk-mapwrap .leaflet-tooltip{font-family:${font};font-size:12px}
        .byk-mm-row:hover{background:rgba(56,189,248,.08)}
        @keyframes bykDash{to{stroke-dashoffset:-36}}
        .byk-flow{animation:bykDash 1.4s linear infinite}
        .byk-mm-scroll{scrollbar-width:none}.byk-mm-scroll::-webkit-scrollbar{display:none}
        @keyframes bykMmIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
        .byk-mm-pop .leaflet-popup-content-wrapper{background:rgba(15,23,42,.94);color:#E2E8F0;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
        .byk-mm-pop .leaflet-popup-content{margin:7px 8px;font-family:${font};font-size:12px}
        .byk-mm-pop .leaflet-popup-tip{background:rgba(15,23,42,.94)}
        .byk-mm-hl:hover{background:rgba(56,189,248,.18)}`}</style>

      <MapTop m={m} />
      <MapStage m={m} />
    </div>
  )
}
