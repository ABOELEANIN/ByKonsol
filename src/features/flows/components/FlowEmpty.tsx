'use client'
import type { FlowB } from './useFlowBuilder'
import { flowInit } from '../data/flow'
import { Btn, C, Empty, Panel, exo } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { DescribeDrawer, GalleryDrawer } from './FlowAI'
import { Sign } from '@/shared/ui/PageIcon'

// shown while the workflow loads, and when the template has no workflow yet
export default function FlowEmpty({ m }: { m: FlowB }) {
  const {
    templateId,
    onChanged,
    supabase,
    toast,
    loading,
    steps,
    busy,
    ro,
    showGallery,
    setShowGallery,
    showDescribe,
    setShowDescribe,
    ai,
    load,
    why,
    recentre,
    start,
    run,
  } = m
  if (loading)
    return (
      <Panel>
        <Empty>LOADING THE WORKFLOW…</Empty>
      </Panel>
    )

  if (why)
    return (
      <Panel>
        <NoAnswer why={why} again={load} />
      </Panel>
    )

  if (!start)
    return (
      <>
        {toast}
        <Panel>
          <div style={{ padding: '28px 24px', textAlign: 'center' }}>
            <div style={{ fontFamily: exo, fontSize: 15, color: C.text, marginBottom: 6 }}>
              This template has no workflow yet
            </div>
            <div style={{ fontSize: 13, color: C.muted, maxWidth: 540, margin: '0 auto 16px' }}>
              Create it to place boxes on a canvas, connect them with arrows, add Yes/No and If/Else paths, timers,
              approvals, emails and calls to other apps.
              {steps.length > 0
                ? ` The ${steps.length} existing steps are placed one after another to start with.`
                : ''}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Btn
                onClick={() => run(() => flowInit(supabase, { p_template: templateId }), 'Workflow created', false)}
                disabled={busy || ro}
              >
                {busy ? 'CREATING…' : 'CREATE WORKFLOW'}
              </Btn>
              <Btn variant="ghost" color={C.blue} disabled={ro} onClick={() => setShowGallery(true)}>
                START FROM A READY-MADE ONE
              </Btn>
              <Btn variant="ghost" color={C.purple} disabled={ro} onClick={() => setShowDescribe(true)}>
                <Sign name="create-with-ai" /> DESCRIBE IT IN WORDS
              </Btn>
            </div>
          </div>
        </Panel>
        {/* outside the panel: a folded one would hide them */}
        {showGallery && (
          <GalleryDrawer
            templateId={templateId}
            hasBoxes={false}
            onClose={() => setShowGallery(false)}
            onBuilt={async () => {
              setShowGallery(false)
              recentre()
              await load()
              onChanged?.()
            }}
          />
        )}
        {showDescribe && (
          <DescribeDrawer
            templateId={templateId}
            hasBoxes={false}
            connected={!!ai?.connected}
            onClose={() => setShowDescribe(false)}
            onBuilt={async () => {
              setShowDescribe(false)
              recentre()
              await load()
              onChanged?.()
            }}
          />
        )}
      </>
    )
  return null
}
