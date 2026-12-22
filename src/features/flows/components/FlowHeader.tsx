'use client'
import type { FlowB } from './useFlowBuilder'
import { flowAutolayout } from '../data/flow'
import { Badge, Btn, C, mono } from '@/shared/ui/kit'
import { ago } from './flowShared'

export default function FlowHeader({ m }: { m: FlowB }) {
  const {
    templateId,
    supabase,
    toast,
    tpl,
    busy,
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
    fit,
    toggleSpeed,
    check,
    publish,
    discard,
    startRun,
    errors,
    warns,
    status,
  } = m
  return (
    <>
      {toast}
      {lock && !lock.mine && (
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
          <span aria-hidden>🔒</span>
          <span style={{ flex: 1 }}>
            {lock.can_edit ? (
              <>
                <b style={{ color: C.text }}>{lock.by || 'Someone'}</b> is editing this workflow
                {lock.since ? ` (since ${ago(lock.since)})` : ''}. You can look around; it refreshes every 30 seconds
                and unlocks when they leave.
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
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <Badge color={status.c}>{status.t}</Badge>
        {tpl?.flow_published_at && (
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>
            LAST PUBLISHED {new Date(tpl.flow_published_at).toLocaleString()}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <Btn small variant="ghost" color={fs ? C.blue : C.sec} onClick={toggleFs}>
          {fs ? '⤡ EXIT FULL SCREEN' : '⤢ FULL SCREEN'}
        </Btn>
        <Btn small variant="ghost" color={C.purple} disabled={ro} onClick={() => setShowDescribe(true)}>
          ✨ DESCRIBE IT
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
        <Btn small variant="ghost" color={replay ? C.blue : C.sec} onClick={() => setPicker(p => !p)}>
          {replay ? 'REPLAYING…' : 'REPLAY A RUN'}
        </Btn>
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
            setTimeout(fit, 60)
          }}
        >
          TIDY UP
        </Btn>
        <Btn small variant="ghost" color={speed ? C.red : C.sec} onClick={toggleSpeed}>
          {speed ? 'HIDE SPEED' : 'SHOW SPEED'}
        </Btn>
        <Btn small variant="ghost" color={errors ? C.red : warns ? C.amber : C.sec} onClick={check}>
          CHECK FOR MISTAKES · {errors}✕ {warns}!
        </Btn>
        {!!tpl?.flow_version && tpl.flow_dirty && (
          <Btn small variant="ghost" color={C.muted} onClick={discard} disabled={busy || ro}>
            DISCARD CHANGES
          </Btn>
        )}
        <Btn small onClick={publish} disabled={busy || ro || (!!tpl?.flow_version && !tpl.flow_dirty)}>
          {tpl?.flow_version ? 'PUBLISH CHANGES' : 'TURN ON · PUBLISH'}
        </Btn>
        {!!tpl?.flow_version && (
          <Btn small variant="ghost" color={C.green} onClick={startRun}>
            ▶ START A RUN
          </Btn>
        )}
      </div>
    </>
  )
}
