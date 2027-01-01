'use client'
import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { Fields, type Values } from '@/features/customs/fields'
import { Badge, C, Empty, PageHeader, Select, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, Hint, RecordWindow, Word } from '@/shared/ui/register'
import { useCrossings, type Crossings } from '../hooks/useCrossings'
import { counted, PAGES, PROOF_FIELDS, shown, STATES, type Code, type Home } from '../lib/crossings'
import { Row } from './Row'

const look: React.CSSProperties = {
  ...{ border: `1px solid ${C.border}`, borderRadius: 6, padding: '8px 10px', minWidth: 200 },
  ...{ background: 'transparent', color: C.text, fontSize: 13 },
}

/** The numbers that need somebody, for the page they belong to */
function Numbers({ code, h }: { code: Code; h: Home }) {
  const n = counted(h)
  return (
    <>
      {code === 'EXF' && <Badge color={n.waits ? C.amber : C.green}>{`Waiting to be sent in: ${n.waits}`}</Badge>}
      {code === 'EXT' && <Badge color={n.late ? C.red : C.green}>{`Past the last day: ${n.late}`}</Badge>}
      {code !== 'EXF' && <Badge color={n.unproven ? C.amber : C.green}>{`Without a proof: ${n.unproven}`}</Badge>}
    </>
  )
}

function Notes({ h }: { h: Home }) {
  return (
    <>
      {h.no_route > 0 && (
        <div style={{ fontSize: 13, color: C.sec, marginTop: 8 }}>
          <Word>{`Customs files without a route yet: ${h.no_route}`}</Word>{' '}
          <Link href="/customs/files" style={{ color: C.blue, textDecoration: 'underline' }}>
            Choose their routes
          </Link>
        </div>
      )}
      {h.hidden > 0 && <Hint>{`The oldest ${h.hidden} finished files are not in this list.`}</Hint>}
    </>
  )
}

function List({ code, m, h }: { code: Code; m: Crossings; h: Home }) {
  const [f, setF] = useState({ state: '', words: '' })
  const rows = shown(h.files, f)
  return (
    <Card
      title="CUSTOMS FILES"
      right={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Numbers code={code} h={h} />
          <input
            aria-label="Shipment, organization, declaration or goods"
            placeholder="Shipment, organization, declaration or goods"
            style={look}
            value={f.words}
            onChange={e => setF({ ...f, words: e.target.value })}
          />
          <Select
            aria-label="Status"
            value={f.state}
            onChange={state => setF({ ...f, state })}
            placeholder="All"
            options={Object.entries(STATES).map(([value, label]) => ({ value, label }))}
          />
        </div>
      }
    >
      <div style={{ padding: '10px 14px' }}>
        <Hint>{PAGES[code].hint}</Hint>
        <Notes h={h} />
      </div>
      {rows.length ? rows.map(c => <Row key={c.file_id} {...{ c, m, h }} />) : <Empty>{PAGES[code].empty}</Empty>}
    </Card>
  )
}

function ProofWindow({ m }: { m: Crossings }) {
  const v = m.proof.row
  if (!v) return null
  return (
    <RecordWindow
      {...{ kicker: 'CUSTOMS', title: 'PROOF OF THE SAME GOODS', busy: m.busy }}
      close={m.proof.close}
      save={() => m.saveProof(v)}
    >
      <Fields specs={PROOF_FIELDS} values={v} set={(part: Values) => m.proof.change(x => ({ ...x, ...part }))} />
    </RecordWindow>
  )
}

/** PERMANENT EXPORTS, TEMPORARY EXPORTS, RE-EXPORTS and RE-IMPORTS: one page with the customs files of one regime */
export function CrossingsClient({ code }: { code: Code }) {
  const { flash, node } = useToast()
  const m = useCrossings(code, flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader kicker="MYCUSTOMS" title={PAGES[code].title} sub={PAGES[code].sub} />
      {m.home ? (
        <>
          <NoAnswer why={m.why} again={m.load} />
          <List code={code} m={m} h={m.home} />
          <ProofWindow m={m} />
        </>
      ) : (
        <Waiting why={m.why} again={m.load} />
      )}
      {node}
    </div>
  )
}
