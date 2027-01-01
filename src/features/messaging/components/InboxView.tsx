'use client'
import Link from '@/shared/lib/nav'
import dynamic from 'next/dynamic'
import type { InboxM } from './useInbox'
import { connectedText } from '../lib/inbox'
import { chip } from './inboxStyles'
import { Btn, C, exo, PageHeader } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import Composer from './Composer'
import InboxFolders from './InboxFolders'
import InboxList from './InboxList'
import { Sign } from '@/shared/ui/Sign'

// The message that was opened, with the cleaner of its HTML, is fetched when it is needed
const InboxReader = dynamic(() => import('./InboxReader'), { loading: () => null })

type Kind = InboxM['kind']
function titleOf(kind: Kind) {
  if (kind === 'personal') return 'Corporate Personal Inbox'
  return kind === 'shared' ? 'Corporate Shared Inbox' : 'Inbox'
}
const FILTERS = { all: 'ALL', unread: 'UNREAD', linked: 'SHIPMENT' }
const filterName = (f: keyof typeof FILTERS | 'agent', needYou: number) =>
  f === 'agent' ? `AGENT${needYou ? ` · ${needYou} NEED YOU` : ''}` : FILTERS[f]
const FILTER_SIGNS = { agent: 'ai-agent', linked: 'hyperlink' } as const

function NoBoxes({ kind }: { kind: Kind }) {
  return (
    <div style={{ padding: 30, border: `1px dashed ${C.border}`, borderRadius: 10, color: C.sec, fontFamily: exo }}>
      {kind === 'shared' ? (
        <>
          No shared mailbox is available to you yet. Shared mailboxes belong to job functions (for example Foreign
          Inbound); they are connected in{' '}
          <Link href="/settings?open=e-mail" style={{ color: C.blue, textDecoration: 'underline' }}>
            Email Setup
          </Link>{' '}
          and shown to the people who hold that function.
        </>
      ) : (
        <>
          Connect your corporate email in{' '}
          <Link href="/settings?open=e-mail" style={{ color: C.blue, textDecoration: 'underline' }}>
            Email Setup
          </Link>{' '}
          to see your messages here.
        </>
      )}
    </div>
  )
}
/** Which mailbox is shown */
function BoxChips({ m }: { m: InboxM }) {
  const { kind, boxes, scope, setScope, setOpen, personal } = m
  return (
    <>
      {kind !== 'personal' &&
        boxes
          .filter(b => b.kind === 'shared')
          .map(b => (
            <button
              key={b.mailbox_id}
              style={chip(scope === b.mailbox_id)}
              onClick={() => {
                setScope(b.mailbox_id)
                setOpen(null)
              }}
              title={b.email_address}
            >
              <Sign name="mail-box" /> {b.function_name || b.email_address}
            </button>
          ))}
      {kind === 'shared' ? null : personal ? (
        <button
          style={chip(scope === 'personal')}
          onClick={() => {
            setScope('personal')
            setOpen(null)
          }}
          title={personal.email_address}
        >
          <Sign name="my-profile" /> My Inbox
        </button>
      ) : (
        <Link href="/settings?open=e-mail" style={{ ...chip(false), textDecoration: 'none' }}>
          <Sign name="my-profile" /> Connect my inbox
        </Link>
      )}
    </>
  )
}

export default function InboxView({ m }: { m: InboxM }) {
  const {
    companyId,
    kind,
    toastNode,
    toast,
    boxes,
    boxesAre,
    loadBoxes,
    filter,
    setFilter,
    q,
    setQ,
    open,
    compose,
    setCompose,
    syncing,
    asCompose,
    load,
    openThread,
    syncNow,
    needYou,
    defaultBox,
  } = m
  return (
    <>
      {toastNode}
      <PageHeader
        kicker="EMAIL"
        title={titleOf(kind)}
        sub={connectedText(boxes.length, boxesAre.known)}
        right={
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn variant="ghost" onClick={syncNow} disabled={syncing || !boxes.length}>
              {syncing ? 'Checking…' : 'Check mail'}
            </Btn>
            <Btn
              onClick={() => defaultBox && setCompose({ box: asCompose(defaultBox), mode: 'new' })}
              disabled={!defaultBox}
            >
              Compose
            </Btn>
          </div>
        }
      />

      {!boxesAre.known ? (
        <Waiting why={boxesAre.why} again={loadBoxes} />
      ) : !boxes.some(b => !kind || b.kind === kind) ? (
        <NoBoxes kind={kind} />
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
            <BoxChips m={m} />
            <span style={{ width: 10 }} />
            {(['all', 'unread', 'agent', 'linked'] as const).map(f => (
              <button key={f} onClick={() => setFilter(f)} style={{ ...chip(filter === f), fontSize: 12 }}>
                {f in FILTER_SIGNS && <Sign name={FILTER_SIGNS[f as keyof typeof FILTER_SIGNS]} />}{' '}
                {filterName(f, needYou)}
              </button>
            ))}
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Search subject or sender"
              style={{
                marginInlineStart: 'auto',
                minWidth: 220,
                background: 'transparent',
                border: `1px solid ${C.border}`,
                borderRadius: 6,
                padding: '6px 10px',
                color: C.text,
                fontFamily: exo,
                fontSize: 14,
              }}
            />
          </div>

          <div
            className="byk-inbox"
            style={{
              display: 'grid',
              gridTemplateColumns: open ? '190px minmax(240px, 360px) 1fr' : '190px 1fr',
              gap: 14,
              alignItems: 'start',
            }}
          >
            <InboxFolders m={m} />

            <InboxList m={m} />

            <InboxReader m={m} />
          </div>
          <style>{`
            .byk-folder .byk-folder-actions { opacity: 0; transition: opacity .12s; }
            .byk-folder:hover .byk-folder-actions, .byk-folder:focus-within .byk-folder-actions { opacity: 1; }
            @media (max-width: 860px) { .byk-inbox { grid-template-columns: 1fr !important; } .byk-folder .byk-folder-actions { opacity: 1; } }
          `}</style>
        </>
      )}

      {compose && (
        <Composer
          mailbox={compose.box}
          source={compose.source}
          mode={compose.mode}
          companyId={companyId}
          onClose={() => setCompose(null)}
          onSent={() => {
            setCompose(null)
            toast('Sent', 'success')
            load()
            if (open) openThread(open)
          }}
        />
      )}
    </>
  )
}
