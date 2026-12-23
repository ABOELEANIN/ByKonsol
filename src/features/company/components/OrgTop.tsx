'use client'
import type { OrgM } from './useOrganisation'
import { Btn, C, PageHeader, Panel, Select } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { DeptDiagram, ReportingDiagram } from './OrgDiagrams'
import { meta, plural, TREE_CSS } from './OrganisationClientParts'

export default function OrgTop({ m }: { m: OrgM }) {
  const {
    isPlatformAdmin,
    node,
    companies,
    companyId,
    setCompanyId,
    depts,
    fns,
    setOpen,
    setDeptForm,
    busy,
    view,
    setView,
    diagramOpen,
    setDiagramOpen,
    showRemoved,
    setShowRemoved,
    companyName,
    pa,
    live,
    removed,
    restore,
    allKeys,
  } = m
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: TREE_CSS }} />
      {node}
      <PageHeader
        kicker={companyName.toUpperCase()}
        title="Organisation"
        sub="Departments, their job functions and the people in each. Steps are assigned to departments; any member can action them."
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {isPlatformAdmin && companies.length > 0 && (
              <Select
                value={companyId}
                onChange={v => v && setCompanyId(v)}
                style={{ minWidth: 200 }}
                options={companies
                  .filter(c => !c.is_platform)
                  .map(c => ({
                    value: c.id,
                    label: c.name,
                    group: c.company_type === 'customer' ? 'PORTAL CUSTOMERS' : 'EXTERNAL ORGANIZATIONS',
                  }))}
              />
            )}
            <Btn
              variant="ghost"
              onClick={restore}
              disabled={busy}
              title="Put back any default departments and functions that are missing"
            >
              RESTORE DEFAULTS
            </Btn>
            {pa.grantable.length > 0 && (
              <Btn variant="ghost" color={C.blue} onClick={() => pa.openAdd()}>
                + PERSON
              </Btn>
            )}
            <Btn onClick={() => setDeptForm({ id: null, name: '' })}>+ DEPARTMENT</Btn>
          </div>
        }
      />

      {/* Diagram */}
      <Panel
        title="HIERARCHY"
        right={
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <Btn
              small
              variant={view === 'dept' ? 'solid' : 'ghost'}
              color={C.blue}
              onClick={() => {
                setView('dept')
                setDiagramOpen(true)
              }}
            >
              BY DEPARTMENT
            </Btn>
            <Btn
              small
              variant={view === 'reporting' ? 'solid' : 'ghost'}
              color={C.blue}
              onClick={() => {
                setView('reporting')
                setDiagramOpen(true)
              }}
            >
              REPORTING LINES
            </Btn>
            <Btn small variant="ghost" color={C.muted} onClick={() => setDiagramOpen(o => !o)}>
              {diagramOpen ? 'HIDE' : 'SHOW'}
            </Btn>
          </div>
        }
      >
        {diagramOpen &&
          (m.waiting ? (
            <Waiting why={m.why} again={m.reload} />
          ) : view === 'dept' ? (
            <DeptDiagram m={m} />
          ) : (
            <ReportingDiagram m={m} />
          ))}
      </Panel>

      {/* List */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          margin: '18px 0 8px',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={meta}>
          {plural(depts.length, 'DEPARTMENT')} · {plural(fns.length, 'FUNCTION')} · {plural(live.length, 'PERSON')}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {removed.length > 0 && (
            <Btn small variant="ghost" color={C.muted} onClick={() => setShowRemoved(v => !v)}>
              {showRemoved ? 'HIDE' : 'SHOW'} REMOVED ({removed.length})
            </Btn>
          )}
          <Btn
            small
            variant="ghost"
            color={C.muted}
            onClick={() => setOpen(Object.fromEntries(allKeys().map(k => [k, true])))}
          >
            EXPAND ALL
          </Btn>
          <Btn small variant="ghost" color={C.muted} onClick={() => setOpen({})}>
            COLLAPSE ALL
          </Btn>
        </div>
      </div>
    </>
  )
}
