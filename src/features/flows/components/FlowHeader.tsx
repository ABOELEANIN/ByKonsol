'use client'
import { momentText } from '@/shared/lib/when'
import type { FlowB } from './useFlowBuilder'
import { flowAutolayout } from '../data/flow'
import { Badge, Btn, C, mono } from '@/shared/ui/kit'
import { ago } from './flowShared'
import { Sign } from '@/shared/ui/Sign'

/** Somebody else is editing, or this person may only look */
function Taken({ lock, takeOver }: { lock: NonNullable<FlowB['lock']>; takeOver: FlowB['takeOver'] }) {
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        padding: '9px 12px',
        marginBottom: 10,
        borderRadius: 8,
        border: `1px solid ${C.amber}55`,
        background: `${C.amber}12`,
        fontSize: 13,
        color: C.sec,
      }}
    >
      <Sign name="lock" size={20} />
      <span style={{ flex: 1 }}>
        {lock.can_edit ? (
          <>
            <b style={{ color: C.text }}>{lock.by || 'Someone'}</b> is editing this workflow
            {lock.since ? ` (since ${ago(lock.since)})` : ''}. You can look around; it refreshes every 30 seconds and
            unlocks when they leave.
          </>
        ) : (
          'View only: only logistics managers can change workflows.'
        )}
      </span>
      {lock.can_edit && (
        <Btn small variant="ghost" color={C.amber} onClick={takeOver}>
          TAKE OVER
        </Btn>
      )}
    </div>
  )
}

/** Publishing, and what is only possible once a workflow was published */
function Publishing({ m }: { m: FlowB }) {
  const live = !!m.tpl?.flow_version
  const changed = live && !!m.tpl?.flow_dirty
  const off = m.busy || m.ro
  return (
    <>
      {changed && (
        <Btn small variant="ghost" color={C.muted} onClick={m.discard} disabled={off}>
          DISCARD CHANGES
        </Btn>
      )}
      <Btn small onClick={m.publish} disabled={off || (live && !changed)}>
        {live ? 'PUBLISH CHANGES' : 'TURN ON · PUBLISH'}
      </Btn>
      {live && (
        <Btn small variant="ghost" color={C.green} onClick={m.startRun}>
          ▶ START A RUN
        </Btn>
      )}
    </>
  )
}

/** A button that is coloured, and says something else, while its part is on */
const Toggle = (p: { on: boolean; color: string; act: () => void; words: [on: string, off: string] }) => (
  <Btn small variant="ghost" color={p.on ? p.color : C.sec} onClick={p.act}>
    {p.words[p.on ? 0 : 1]}
  </Btn>
)

/** Red with errors, amber with warnings only */
function checkColor(errors: number, warns: number) {
  if (errors) return C.red
  return warns ? C.amber : C.sec
}

export default function FlowHeader({ m }: { m: FlowB }) {
  const {
    templateId,
    supabase,
    toast,
    tpl,
    speed,
    fs,
    toggleFs,
    lock,
    ro,
    setShowHistory,
    setTesting,
    setPicker,
    replay,
    setShowGallery,
    setShowDescribe,
    setShowAi,
    ai,
    takeOver,
    run,
    fitSoon,
    toggleSpeed,
    check,
    errors,
    warns,
    status,
  } = m
  return (
    <>
      {toast}
      {lock && !lock.mine && <Taken lock={lock} takeOver={takeOver} />}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <Badge color={status.c}>{status.t}</Badge>
        {tpl?.flow_published_at && (
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
            LAST PUBLISHED {momentText(tpl.flow_published_at)}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <Toggle on={fs} color={C.blue} act={toggleFs} words={['⤡ EXIT FULL SCREEN', '⤢ FULL SCREEN']} />
        <Btn small variant="ghost" color={C.purple} disabled={ro} onClick={() => setShowDescribe(true)}>
          <Sign name="create-with-ai" /> DESCRIBE IT
        </Btn>
        <Btn small variant="ghost" color={C.sec} disabled={ro} onClick={() => setShowGallery(true)}>
          READY-MADE
        </Btn>
        <Btn small variant="ghost" color={ai?.connected ? C.green : C.amber} onClick={() => setShowAi(true)}>
          AI SETTINGS
        </Btn>
        <Btn small variant="ghost" color={C.purple} disabled={!lock?.can_edit} onClick={() => setTesting(true)}>
          ▶ TEST RUN
        </Btn>
        <Toggle on={!!replay} color={C.blue} act={() => setPicker(p => !p)} words={['REPLAYING…', 'REPLAY A RUN']} />
        <Btn small variant="ghost" color={C.sec} onClick={() => setShowHistory(true)}>
          HISTORY
        </Btn>
        <Btn
          small
          variant="ghost"
          color={C.sec}
          disabled={ro}
          onClick={async () => {
            await run(() => flowAutolayout(supabase, { p_template: templateId }), 'Tidied up')
            fitSoon()
          }}
        >
          TIDY UP
        </Btn>
        <Toggle on={!!speed} color={C.red} act={toggleSpeed} words={['HIDE SPEED', 'SHOW SPEED']} />
        <Btn small variant="ghost" color={checkColor(errors, warns)} onClick={check}>
          CHECK FOR MISTAKES · {errors}✕ {warns}!
        </Btn>
        <Publishing m={m} />
      </div>
    </>
  )
}
