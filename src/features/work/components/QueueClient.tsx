'use client'
import NotificationsPanel from './NotificationsPanel'
import { QueueBreakdown, QueueFigures, PortalTabs } from './QueueParts'
import { QueueFilters, QueueSteps } from './QueueSteps'
import { useQueue, type Person, type Queue, type QueueMe } from './useQueue'
import { ALL } from '../lib/queue'
import { C, PageHeader, Select, mono, useToast } from '@/shared/ui/kit'
import { roleLabel } from '@/shared/lib/roleLabel'
import { useT } from '@/infra/i18n/client'

const personOption = (p: Person, t: (text: string) => string) => ({
  value: p.id,
  label: `${p.full_name} · ${t(roleLabel(p.portal_role))}`,
  group: p.company,
})

function ActingAs({ m }: { m: Queue }) {
  const t = useT()
  return (
    <div style={{ width: 320 }}>
      <div style={{ fontFamily: mono, fontSize: 11, color: C.purple, letterSpacing: '0.03em', marginBottom: 4 }}>
        ACTING AS
      </div>
      <Select
        value={m.actingAs}
        onChange={m.actAs}
        placeholder="— myself (Super Admin) —"
        options={m.people.map(p => personOption(p, t))}
      />
    </div>
  )
}

/**
 * Department portals. Every department a person belongs to has its own portal: a dashboard and its own list of steps.
 * Someone in more than one department also gets a consolidated portal that adds them all together.
 * Logistics Managers and External Admins see a portal for each department of their company.
 */
export default function QueueClient({ me }: { me: QueueMe }) {
  const { flash, node } = useToast()
  const m = useQueue(me, flash)
  const all = m.tab === ALL
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={`${me.organization_name.toUpperCase()} · ${all ? 'CONSOLIDATED PORTAL' : 'DEPARTMENT PORTAL'}`}
        title={all ? 'ALL MY DEPARTMENTS' : m.depts.find(d => d.id === m.tab)?.name.toUpperCase() || 'MY STEPS'}
        sub={
          all
            ? `EVERY STEP ACROSS ${m.depts.length} DEPARTMENTS, IN ONE VIEW`
            : 'STEPS ASSIGNED TO THIS DEPARTMENT — ANY MEMBER CAN ACTION THEM'
        }
        right={me.isPlatformAdmin ? <ActingAs m={m} /> : undefined}
      />
      {!m.actingAs && <NotificationsPanel />}
      <PortalTabs m={m} />
      <QueueFigures m={m} />
      <QueueBreakdown m={m} />
      <QueueFilters m={m} />
      <QueueSteps m={m} />
      {node}
    </div>
  )
}
