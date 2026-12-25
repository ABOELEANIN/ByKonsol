'use client'
import { Btn, C, exo } from '@/shared/ui/kit'
import { ownerKey, type Thread } from '../../lib/inbox'
import type { InboxM } from '../useInbox'

type Props = { m: InboxM; open: Thread }

function FolderChoice({ m, open }: Props) {
  const opts = m.folders.filter(f => ownerKey(f) === ownerKey(open))
  return (
    <select
      aria-label="Move to folder"
      value={open.folder_id || ''}
      onChange={e => m.moveThread(open.id, e.target.value || null)}
      style={{
        background: C.bg,
        border: `1px solid ${C.border}`,
        borderRadius: 6,
        padding: '4px 6px',
        color: C.text,
        fontFamily: exo,
        fontSize: 13,
      }}
    >
      <option value="">{open.folder_id ? 'Move to Inbox' : 'In Inbox'}</option>
      {opts.map(f => (
        <option key={f.id} value={f.id}>
          {open.folder_id === f.id ? `In folder ${f.name}` : `Move to ${f.name}`}
        </option>
      ))}
    </select>
  )
}

/** The subject of the open e-mail and what can be done with it. */
export function ReaderHead({ m, open }: Props) {
  const { startReply } = m
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 10,
        alignItems: 'flex-start',
        marginBottom: 12,
      }}
    >
      <h2 style={{ margin: 0, fontFamily: exo, fontSize: 17, color: C.text }}>{open.subject || '(no subject)'}</h2>
      <div style={{ display: 'flex', gap: 6, flex: 'none' }}>
        <Btn small onClick={() => startReply('reply')}>
          Reply
        </Btn>
        <Btn small variant="ghost" onClick={() => startReply('reply_all')}>
          Reply all
        </Btn>
        <Btn small variant="ghost" onClick={() => startReply('forward')}>
          Forward
        </Btn>
        <FolderChoice m={m} open={open} />
        <Btn small variant="ghost" onClick={() => m.setShipPick(p => (p ? null : { q: '', found: null }))}>
          Link to shipment
        </Btn>
        <Btn small variant="ghost" onClick={() => m.archive(open)}>
          Archive
        </Btn>
        <Btn small variant="ghost" onClick={() => m.setOpen(null)}>
          Close
        </Btn>
      </div>
    </div>
  )
}
