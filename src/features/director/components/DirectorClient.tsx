'use client'

import { Btn, C, exo } from '@/shared/ui/kit'
import { useDirectorDesk } from '../hooks/useDirectorDesk'
import { DeskList } from './desk/DeskList'
import { Overview } from './desk/Overview'
import { GOLD, TABS, card, lab } from './directorShared'

/** All data of the organizations a Logistics Director directs, in one place. */
export default function DirectorClient() {
  const m = useDirectorDesk()
  const { cos } = m
  if (!cos)
    return (
      <div style={{ ...lab, padding: 24 }}>
        {m.cosFailed ? (
          <>
            <span role="alert">{m.cosFailed}</span>{' '}
            <Btn small variant="ghost" onClick={m.loadCos}>
              TRY AGAIN
            </Btn>
          </>
        ) : (
          'LOADING…'
        )}
      </div>
    )
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 1400 }}>
      <div>
        <div style={{ ...lab, color: GOLD }}>LOGISTICS DIRECTOR</div>
        <div style={{ fontFamily: exo, fontSize: 22, fontWeight: 700, color: C.text, marginTop: 4 }}>
          My organizations
        </div>
        <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginTop: 6, lineHeight: 1.6, maxWidth: 820 }}>
          <span>All data of the organizations you direct, in one place.</span>{' '}
          <span>
            To work inside one organization, act as its Logistics Manager: you then see exactly what that Logistics
            Manager sees, until you press STOP.
          </span>
        </div>
      </div>
      {cos.length === 0 && (
        <div style={card}>
          <span style={{ fontFamily: exo, color: C.sec }}>
            No organizations are linked to you yet. Ask the Portal Super Admin to add your organizations.
          </span>
        </div>
      )}
      {cos.length > 0 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={lab}>ORGANIZATION</span>
          <select
            aria-label="Organization"
            value={m.co}
            onChange={e => m.setCo(e.target.value)}
            style={{
              background: C.bg,
              color: C.text,
              border: `1px solid ${C.border}`,
              borderRadius: 6,
              padding: '7px 10px',
              fontFamily: exo,
              fontSize: 13,
            }}
          >
            <option value="">All my organizations</option>
            {cos.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {TABS.map(t => (
              <Btn
                key={t}
                small
                variant={t === m.tab ? undefined : 'ghost'}
                color={t === m.tab ? GOLD : C.sec}
                onClick={() => m.open(t)}
              >
                {t}
              </Btn>
            ))}
          </div>
        </div>
      )}
      {m.message && (
        <div role="alert" style={{ fontFamily: exo, fontSize: 13, color: C.red }}>
          {m.message}
        </div>
      )}

      {m.tab === 'OVERVIEW' ? <Overview m={m} cos={cos} /> : cos.length > 0 && <DeskList m={m} tab={m.tab} cos={cos} />}
    </div>
  )
}
