'use client'
import dynamic from 'next/dynamic'
import type { FlowB } from './useFlowBuilder'
import { getNode } from '../data/reads'
import { deleteEdge, updateEdge } from '../data/tables'
import { flowAdd, flowDeleteNode } from '../data/flow'
import { Badge, Btn, C, Panel } from '@/shared/ui/kit'
import { AddDrawer, EdgeDrawer, NodeDrawer } from './FlowDrawers'
import { InspectDrawer, TestDrawer } from './FlowDebug'
import { WNode } from './flowShared'
import { AiSettingsDrawer, DescribeDrawer, GalleryDrawer } from './FlowAI'
import { varsFor } from '../lib/flowVars'

// opened by a click: loaded at that moment, so the page itself stays light
const FormBuilder = dynamic(() => import('./FormBuilder'))
const FlowHistory = dynamic(() => import('./FlowHistory'))

export default function FlowPanels({ m }: { m: FlowB }) {
  const {
    templateId,
    accent,
    onChanged,
    supabase,
    flash,
    nodes,
    edges,
    steps,
    phases,
    fields,
    depts,
    fns,
    tpl,
    busy,
    adding,
    setAdding,
    editing,
    setEditing,
    edgeEdit,
    setEdgeEdit,
    formFor,
    setFormFor,
    issues,
    showIssues,
    setShowIssues,
    undoS,
    redoS,
    bump,
    ro,
    showHistory,
    setShowHistory,
    testing,
    setTesting,
    replay,
    rmap,
    inspect,
    setInspect,
    showGallery,
    setShowGallery,
    showDescribe,
    setShowDescribe,
    showAi,
    setShowAi,
    ai,
    tplList,
    kb,
    load,
    stepOf,
    nodeById,
    start,
    title,
    checkpoint,
    run,
    fit,
    compare,
    loadReplay,
    allFields,
    errors,
    warns,
  } = m
  return (
    <>
      {showIssues && issues.length > 0 && (
        <Panel
          title={`CHECK · ${errors} MISTAKE${errors !== 1 ? 'S' : ''} · ${warns} WARNING${warns !== 1 ? 'S' : ''}`}
          style={{ marginTop: 12 }}
          right={
            <Btn small variant="ghost" color={C.muted} onClick={() => setShowIssues(false)}>
              CLOSE
            </Btn>
          }
        >
          <div style={{ padding: '6px 16px 12px' }}>
            {issues.map((i, k) => (
              <div
                key={k}
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  padding: '6px 0',
                  borderBottom: `1px solid ${C.border}`,
                }}
              >
                <Badge color={i.severity === 'ERROR' ? C.red : C.amber}>
                  {i.severity === 'ERROR' ? 'MUST FIX' : 'CHECK'}
                </Badge>
                <span style={{ flex: 1, fontSize: 13, color: C.sec }}>{i.message}</span>
                {i.node_id && nodeById(i.node_id) && (
                  <Btn small variant="ghost" color={C.sec} onClick={() => setEditing(nodeById(i.node_id!)!)}>
                    OPEN
                  </Btn>
                )}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {adding && (
        <AddDrawer
          kind={adding.kind}
          slot={adding.slot}
          phases={phases}
          busy={busy}
          onClose={() => setAdding(null)}
          onAdd={async (k, name, phase) => {
            const s = adding.slot
            const id = await run<string>(() =>
              flowAdd(supabase, {
                p_template: templateId,
                p_kind: k,
                p_label: name.trim() || null,
                p_phase: phase || null,
                p_x: s.x,
                p_y: s.y,
                p_after: s.after,
                p_branch: s.branch,
                p_before: s.before,
              }),
            )
            setAdding(null)
            if (typeof id === 'string' && k !== 'END') {
              const fresh = (await getNode(supabase, id)).data as WNode | null
              if (fresh) setEditing(fresh)
            }
          }}
        />
      )}

      {editing && (
        <NodeDrawer
          key={editing.id}
          n={editing}
          step={stepOf(editing)}
          phases={phases}
          steps={steps}
          fields={allFields}
          depts={depts}
          fns={fns}
          templates={tplList}
          knowledge={kb}
          incoming={edges.filter(e => e.to_node === editing.id).length}
          vars={varsFor(editing, { start, nodes, edges, steps, fields, title })}
          readOnly={ro}
          beforeSave={checkpoint}
          onClose={() => setEditing(null)}
          onForm={s => setFormFor(s)}
          onSaved={async () => {
            setEditing(null)
            flash('Saved')
            await load()
            onChanged?.()
          }}
          onDelete={async () => {
            const ok = await run(
              () => flowDeleteNode(supabase, { p_node: editing.id }),
              'Box removed · Ctrl+Z brings it back',
            )
            if (ok) setEditing(null)
          }}
        />
      )}

      {edgeEdit && (
        <EdgeDrawer
          key={edgeEdit.id}
          e={edgeEdit}
          from={nodeById(edgeEdit.from_node)}
          to={nodeById(edgeEdit.to_node)}
          title={title}
          steps={steps}
          fields={allFields}
          readOnly={ro}
          onClose={() => setEdgeEdit(null)}
          onSave={async cfg => {
            const ok = await run(() => updateEdge(supabase, edgeEdit.id, { config: cfg }), 'Arrow saved')
            if (ok) setEdgeEdit(null)
          }}
          onBranch={async b => {
            const ok = await run(() => updateEdge(supabase, edgeEdit.id, { branch: b }), 'Arrow saved')
            if (ok) setEdgeEdit(null)
          }}
          onDelete={async () => {
            const ok = await run(() => deleteEdge(supabase, edgeEdit.id), 'Arrow removed')
            if (ok) setEdgeEdit(null)
          }}
        />
      )}

      {formFor && (
        <FormBuilder
          stepId={formFor.id}
          stepName={formFor.name}
          accent={accent}
          onClose={() => setFormFor(null)}
          onSaved={n => {
            flash(`Form saved · ${n} field${n !== 1 ? 's' : ''}`)
            setFormFor(null)
            load()
          }}
        />
      )}

      {showGallery && (
        <GalleryDrawer
          templateId={templateId}
          hasBoxes={nodes.length > 1}
          onClose={() => setShowGallery(false)}
          onBuilt={async () => {
            setShowGallery(false)
            undoS.current = []
            redoS.current = []
            await load()
            onChanged?.()
            setTimeout(fit, 80)
            flash('Ready-made workflow added')
          }}
        />
      )}
      {showDescribe && (
        <DescribeDrawer
          templateId={templateId}
          hasBoxes={nodes.length > 1}
          connected={!!ai?.connected}
          onClose={() => setShowDescribe(false)}
          onBuilt={async () => {
            setShowDescribe(false)
            undoS.current = []
            redoS.current = []
            await load()
            onChanged?.()
            setTimeout(fit, 80)
            flash('Drawn from your description')
          }}
        />
      )}
      {showAi && tpl && <AiSettingsDrawer company={tpl.tenant_id} onClose={() => setShowAi(false)} onChanged={load} />}

      {testing && (
        <TestDrawer
          templateId={templateId}
          start={start}
          nodes={nodes}
          title={title}
          onClose={() => setTesting(false)}
          onStarted={id => {
            setTesting(false)
            flash('Test run started')
            loadReplay({
              id,
              reference: 'TEST',
              is_test: true,
              flow_status: 'RUNNING',
              flow_version: 0,
              created_at: new Date().toISOString(),
              done: 0,
              total: 0,
            })
          }}
        />
      )}

      {inspect && replay && (
        <InspectDrawer
          key={inspect.id + (rmap.flow[inspect.id]?.status || '')}
          run={replay}
          node={nodes.find(x => x.id === inspect.id) || inspect}
          row={rmap.flow[inspect.id]}
          runNodeId={rmap.runNode[inspect.id]}
          fields={fields}
          title={title(inspect)}
          canPin={!ro}
          onClose={() => setInspect(null)}
          onChanged={async () => {
            await load()
            await loadReplay(replay)
          }}
        />
      )}

      {showHistory && (
        <FlowHistory
          templateId={templateId}
          readOnly={ro}
          onClose={() => setShowHistory(false)}
          onCompare={compare}
          onRestored={async () => {
            setShowHistory(false)
            undoS.current = []
            redoS.current = []
            bump(x => x + 1)
            await load()
            onChanged?.()
            flash('Restored into the draft · publish to make it live')
          }}
        />
      )}
    </>
  )
}
