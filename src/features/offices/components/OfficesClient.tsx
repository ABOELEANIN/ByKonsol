'use client'
import { Field, PageHeader, Select, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useOffices, type Tab } from '../hooks/useOffices'
import { Gaps } from './Gaps'
import { ExportPorts } from './ExportPorts'
import { ImportWindow } from './ImportWindow'
import { Lists } from './Lists'

const TABS: [Tab, string][] = [
  ['LISTS', 'PUBLISHED LISTS'],
  ['GAPS', 'WHAT NOBODY HAS SAID YET'],
  ['PORTS', 'NEW EXPORT SYSTEM'],
]

/** CUSTOMS OFFICES: published lists of customs offices and ports with their source, and the places nobody has confirmed */
export function OfficesClient() {
  const { flash, node } = useToast()
  const m = useOffices(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCUSTOMS"
        title="CUSTOMS OFFICES"
        sub="Published lists of customs offices and ports with their source, and the places for which nobody has said what may be done there."
      />
      {!home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <div style={{ maxWidth: 280, marginBottom: 12 }}>
            <Field label="COUNTRY">
              <Select
                value={m.country}
                onChange={m.choose}
                options={home.countries.map(c => ({ value: c.code, label: c.name }))}
              />
            </Field>
          </div>
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          {m.tab === 'LISTS' && <Lists m={m} home={home} />}
          {m.tab === 'GAPS' && <Gaps home={home} />}
          {m.tab === 'PORTS' && <ExportPorts flash={flash} />}
          <ImportWindow m={m} />
        </>
      )}
      {node}
    </div>
  )
}
