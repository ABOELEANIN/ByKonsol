'use client'
import { momentText } from '@/shared/lib/when'
import type { DetailsM } from './useDetailsTab'
import { Badge, Btn, C, Empty, Panel, exo, mono } from '@/shared/ui/kit'
import { lab, Search } from './shared'
import { Waiting } from '@/shared/ui/NoAnswer'
import DetailsBasics from './DetailsBasics'
import DetailsStock from './DetailsStock'
import DetailsMore from './DetailsMore'

export default function DetailsView({ m }: { m: DetailsM }) {
  const { supabase, tenant, code, setCode, d, busy, w, save, i } = m
  return (
    <>
      <Panel>
        <div style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lab}>GOODS/SERVICE</span>
          <div style={{ width: 420 }}>
            <Search
              rpc="fn_itemx_item_search"
              supabase={supabase}
              tenant={tenant}
              value={code}
              onPick={h => setCode(h.code)}
              placeholder="Search goods/service code or name…"
              keyOf={h => h.code}
              render={h => (
                <>
                  <span style={{ fontFamily: mono, color: C.text, fontSize: 12 }}>{h.code}</span>
                  <span
                    dir="auto"
                    style={{
                      fontFamily: exo,
                      color: C.sec,
                      fontSize: 12,
                      flex: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {h.name}
                  </span>
                  <Badge color={C.muted}>{h.type}</Badge>
                  {h.is_template && <Badge color="#FB923C">STYLE</Badge>}
                </>
              )}
            />
          </div>
          {d && (
            <>
              <span style={{ fontFamily: exo, color: C.text }}>{i.description}</span>
              <Badge color={C.muted}>{i.type_code}</Badge>
              <Badge color={i.status === 'ACTIVE' ? '#22C55E' : '#94A3B8'}>{i.status}</Badge>
              {i.parent_code && (
                <span style={lab}>
                  VARIANT OF <span style={{ color: C.text }}>{i.parent_code}</span>
                </span>
              )}
              <span style={{ ...lab, marginInlineStart: 'auto' }}>
                LAST CHANGED <span style={{ color: C.text }}>{i.updated_at ? momentText(i.updated_at) : '—'}</span>
                {i.updated_by && (
                  <>
                    {' '}
                    · BY <span style={{ color: C.text }}>{i.updated_by}</span>
                  </>
                )}
              </span>
              {w && (
                <Btn disabled={busy} onClick={save}>
                  {busy ? 'SAVING…' : 'SAVE'}
                </Btn>
              )}
            </>
          )}
        </div>
      </Panel>
      {!d ? (
        <Panel>{code ? <Waiting why={m.failed} again={m.read} /> : <Empty>PICK GOODS/SERVICE</Empty>}</Panel>
      ) : (
        <>
          <DetailsBasics m={m} />

          <DetailsStock m={m} />

          <DetailsMore m={m} />
        </>
      )}
    </>
  )
}
