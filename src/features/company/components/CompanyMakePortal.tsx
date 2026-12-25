'use client'
import { Btn, C, Drawer, Field, Input, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { becomesText, type Candidate } from '../lib/companies'
import type { MakePortal } from './useMakePortal'

function CandidateRow({ c, on, onPick }: { c: Candidate; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      style={{
        textAlign: 'start',
        padding: '10px 12px',
        cursor: 'pointer',
        border: 'none',
        borderBottom: `1px solid ${C.border}`,
        background: on ? 'rgba(99,102,241,0.10)' : 'transparent',
        borderInlineStart: `2px solid ${on ? C.indigo : 'transparent'}`,
      }}
    >
      <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: on ? C.text : C.sec }}>{c.name}</div>
      <div style={{ fontFamily: mono, fontSize: 12, color: c.temporary ? C.amber : C.muted, marginTop: 3 }}>
        {`${c.tax_id} · ${c.country || '—'} · EXTERNAL ORGANIZATION`}
        {c.temporary && ' · TEMPORARY TAX ID'}
      </div>
    </button>
  )
}

/** The candidates, or what to do when there are none. */
function Candidates({ m }: { m: MakePortal }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        border: `1px solid ${C.border}`,
        borderRadius: 4,
        maxHeight: 280,
        overflowY: 'auto',
      }}
    >
      {m.found.length === 0 && (
        <div style={{ padding: 14, fontFamily: exo, fontSize: 13, color: C.muted }}>
          {m.search.trim().length < 2
            ? 'Type a name or Tax ID to find an external organization.'
            : 'No external organization matches. Use + NEW ORGANIZATION for an organization that is not in any list yet.'}
        </div>
      )}
      {m.found.map(c => (
        <CandidateRow key={c.id} c={c} on={m.pick?.id === c.id} onPick={() => m.setPick(c)} />
      ))}
    </div>
  )
}

/** What happens to the picked organization, or why it can not become a Portal Customer. */
function Outcome({ pick }: { pick: Candidate }) {
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: pick.temporary ? C.amber : C.muted, lineHeight: 1.7 }}>
      {pick.temporary
        ? 'This organization has a temporary Tax ID. Verify its real Tax ID in the External Organizations list first.'
        : becomesText(pick).map(text => <span key={text}>{text} </span>)}
    </div>
  )
}

/** Makes an external organization a Portal Customer. */
export function CompanyMakePortal({ m }: { m: MakePortal }) {
  return (
    <Drawer
      open={m.open}
      onClose={m.close}
      kicker="PLATFORM"
      title={m.pick ? 'UPGRADE TO PORTAL CUSTOMER' : 'MAKE A PORTAL ORGANIZATION'}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={m.close}>
            CANCEL
          </Btn>
          <Btn disabled={m.busy || !m.pick || m.pick.temporary} onClick={m.make}>
            {m.busy ? 'SAVING…' : 'MAKE PORTAL CUSTOMER'}
          </Btn>
        </>
      }
    >
      {!m.fixed && (
        <Field label="FIND THE EXTERNAL ORGANIZATION">
          <Input
            autoFocus
            value={m.search}
            onChange={e => m.find(e.target.value)}
            placeholder="Name or Tax ID, at least 2 characters"
          />
        </Field>
      )}
      {m.why ? <NoAnswer why={m.why} again={m.again} /> : <Candidates m={m} />}
      {m.pick && <Outcome pick={m.pick} />}
    </Drawer>
  )
}
