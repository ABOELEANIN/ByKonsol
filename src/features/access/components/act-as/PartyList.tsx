import { Btn, C, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { ACT_COLOR, ACT_NONE, lab, type ActAsState } from '../actAsShared'
import type { ActPicker } from '../../hooks/useActPicker'
import type { Acting } from '../../hooks/useActing'

type Props = { st: ActAsState; picker: ActPicker; acting: Acting }
type Party = { organization_id: string; prt_code: string | null; name: string | null; country: string | null }

const note = (text: string) => <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, padding: 8 }}>{text}</div>

/** The external organizations of the chosen kind */
export function PartyList({ st, picker, acting }: Props) {
  const { rows, why, again } = picker.parties
  if (why) return <NoAnswer why={why} again={again} />
  if (!rows) return picker.customer || !picker.plat ? note('Loading…') : null
  if (!rows.length) return note(ACT_NONE[picker.type] || 'No external organizations found.')
  return rows.map(({ organization_id, ...r }) =>
    organization_id ? (
      <PartyRow key={`${organization_id}${r.prt_code}`} r={{ ...r, organization_id }} {...{ st, picker, acting }} />
    ) : null,
  )
}

const isCurrent = (st: Props['st'], r: Party, { plat, customer, type }: Props['picker']) =>
  st.active &&
  st.organization_id === r.organization_id &&
  st.party_type === type &&
  (!plat || st.customer_id === customer)

function PartyRow({ r, st, picker, acting }: Props & { r: Party }) {
  const current = isCurrent(st, r, picker)
  const mayBeAdmin = picker.plat || !!st.manager_customer_id || !!st.ext_ok
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        border: `1px solid ${current ? ACT_COLOR : C.border}`,
        borderRadius: 6,
        padding: '8px 10px',
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          dir="auto"
          style={{
            fontFamily: exo,
            fontSize: 14,
            color: C.text,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={r.name ?? undefined}
        >
          {r.name}
        </div>
        <div style={{ fontFamily: mono, fontSize: 11, color: C.faint }}>
          {r.prt_code}
          {r.country ? ` · ${r.country}` : ''}
        </div>
      </div>
      {current ? (
        <span style={{ ...lab, color: ACT_COLOR }}>CURRENT</span>
      ) : (
        <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          <Btn small color={ACT_COLOR} disabled={acting.busy} onClick={() => acting.start(r.organization_id)}>
            ACT AS
          </Btn>
          {mayBeAdmin && (
            <Btn
              small
              variant="ghost"
              color={ACT_COLOR}
              disabled={acting.busy}
              onClick={() => acting.startExternal(r.organization_id)}
            >
              AS EXTERNAL ADMIN
            </Btn>
          )}
        </span>
      )}
    </div>
  )
}
