import Link from '@/shared/lib/nav'
import type { ReactNode } from 'react'
import { C, Empty, Panel, exo, mono } from '@/shared/ui/kit'
import { byDepartment, type Dept, type Func, type Mailbox } from '../../lib/emailSetup'
import { MailboxRow, type MailboxActions } from './MailboxRow'

function GroupTitle({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        padding: '14px 16px 6px',
        fontFamily: mono,
        fontSize: 12,
        color: C.faint,
        letterSpacing: '0.03em',
      }}
    >
      {children}
    </div>
  )
}

/** One mailbox for each function, under the departments of the organization */
export function SharedMailboxes({
  shared,
  depts,
  funcs,
  act,
}: {
  shared: Mailbox[]
  depts: Dept[]
  funcs: Func[]
  act: MailboxActions
}) {
  const { groups, loose } = byDepartment(depts, funcs)
  const connected = shared.filter(m => m.is_active).length
  const line = (f: Func) => (
    <MailboxRow
      key={f.id}
      kind="shared"
      m={shared.find(m => m.function_id === f.id)}
      title={f.name}
      sub="No mailbox connected"
      func={f}
      act={act}
    />
  )
  return (
    <Panel title={`SHARED MAILBOXES · ONE PER FUNCTION · ${connected} OF ${funcs.length} CONNECTED`}>
      <div style={{ padding: '10px 16px 0', fontFamily: exo, fontSize: 13, color: C.sec }}>
        Everyone assigned to a function sees its shared inbox. MyLogistics AI agents only ever send from these shared
        mailboxes.
      </div>
      {groups.map(({ dept, functions }) => (
        <div key={dept.id}>
          <GroupTitle>
            {dept.name.toUpperCase()}
            {dept.is_active === false ? ' · SWITCHED OFF' : ''}
          </GroupTitle>
          {functions.map(line)}
        </div>
      ))}
      {loose.length > 0 && (
        <div>
          <GroupTitle>NO DEPARTMENT</GroupTitle>
          {loose.map(line)}
        </div>
      )}
      {!funcs.length && (
        <Empty>
          NO FUNCTIONS YET ·{' '}
          <Link href="/organisation" style={{ color: C.blue, textDecoration: 'underline' }}>
            ADD THEM IN ORGANISATION
          </Link>
        </Empty>
      )}
      <div style={{ padding: '10px 16px', fontFamily: exo, fontSize: 13, color: C.faint }}>
        Departments and functions are managed in{' '}
        <Link href="/organisation" style={{ color: C.blue, textDecoration: 'underline' }}>
          Organisation
        </Link>
        .
      </div>
    </Panel>
  )
}
