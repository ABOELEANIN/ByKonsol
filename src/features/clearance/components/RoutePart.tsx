import { useState } from 'react'
import { Fields } from '@/features/customs/fields'
import { PROCEDURES, SCENARIOS, wordOf } from '@/features/customs/names'
import { RulesOfFile } from '@/features/rules/parts'
import { Btn, C, Input, Select } from '@/shared/ui/kit'
import { Card, Hint, Word } from '@/shared/ui/register'
import type { Opened } from '../hooks/useFiles'
import { firstPurpose, movementFields, purposeOptions, routeOpen, say, type Route, type Verdict } from '../lib/files'
import { CONDITIONS, PURPOSES, REASONS, ROUTES } from '../lib/words'
import { Sources, VerdictBadge } from './parts'

const pad = { padding: '12px 14px' }

function Movement({ m }: { m: Opened }) {
  const parts = m.home.files.some(f => f.id === m.file.file.id && f.parts > 1)
  return (
    <Card title="1. WHERE ARE THE GOODS NOW, WHERE ARE THEY GOING, AND WHAT WILL HAPPEN TO THEM?">
      <div style={pad}>
        <Fields specs={movementFields(m.home.people, parts)} values={m.movement} set={m.typeMovement} />
        <div style={{ marginTop: 12 }}>
          <Btn disabled={m.busy || !m.home.may_prepare} onClick={() => void m.saveMovement()}>
            SAVE
          </Btn>
        </div>
      </div>
    </Card>
  )
}

function OfCapacity({ of, purpose }: { of: Opened['file']['capacity']; purpose: string | null }) {
  if (!of || !purpose || !of.purposes.includes(purpose)) return null
  return <Hint>{`This purpose belongs to the capacity ${of.code} of the shipment.`}</Hint>
}

const Named = ({ what, name }: { what: string; name: string }) => (
  <div style={{ color: C.faint, fontSize: 12 }}>
    <Word>{what}</Word> <Word>{name}</Word>
  </div>
)
/** How the goods go through customs, and why they leave as Logistics said it */
function ExportHow({ m }: { m: Opened }) {
  const { scenario, procedure } = m.file
  const open = [scenario, procedure].some(x => x?.confirmed === false)
  if (!scenario && !procedure) return null
  return (
    <div style={{ ...pad, display: 'grid', gap: 4 }}>
      {procedure && <Named what="Procedure:" name={wordOf(PROCEDURES, procedure.code)} />}
      {scenario && <Named what="Scenario:" name={wordOf(SCENARIOS, scenario.code)} />}
      {scenario?.left_out && (
        <div role="alert" style={{ color: C.red, fontSize: 12 }}>
          <Word>The route of this file does not fit the scenario of the shipment. Choose the route again.</Word>
        </div>
      )}
      {open && <Hint>The customs broker still has to confirm that this matches the official procedure.</Hint>}
    </div>
  )
}

type Option = { code: string; verdict: Verdict }
/** The purposes the route can serve; the answer of the rules stands beside the one that is chosen */
function Purposes({ m, r, options }: { m: Opened; r: Route; options: Option[] }) {
  const [purpose, setPurpose] = useState(() => firstPurpose(m.file, r.code, options))
  const { capacity } = m.file
  const verdict = options.find(o => o.code === purpose)?.verdict
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select
          aria-label={`Purpose for ${say(ROUTES, r.code)}`}
          value={purpose ?? ''}
          onChange={setPurpose}
          placeholder="Choose the purpose"
          options={options.map(o => ({ value: o.code, label: say(PURPOSES, o.code) }))}
        />
        {verdict && <VerdictBadge of={verdict} />}
        <Btn
          small
          disabled={m.busy || !verdict || !m.home.may_prepare || !routeOpen(m.file.file, r.code, purpose)}
          onClick={() => void m.choose(r.code, purpose ?? '')}
        >
          TAKE THIS ROUTE
        </Btn>
      </div>
      {verdict && <Hint>{say(REASONS, verdict)}</Hint>}
      <OfCapacity of={capacity} purpose={purpose} />
    </>
  )
}
function Candidate({ m, r }: { m: Opened; r: Route }) {
  const options = purposeOptions(r)
  return (
    <div style={{ padding: '12px 14px', borderTop: `1px solid ${C.border}`, display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', color: C.text }}>
        <strong>
          <Word>{say(ROUTES, r.code)}</Word>
        </strong>
        {m.file.file.route === r.code && <span style={{ color: C.green, fontSize: 12 }}>Chosen</span>}
      </div>
      <Hint>{say(CONDITIONS, r.code)}</Hint>
      {options.length ? <Purposes m={m} r={r} options={options} /> : <Hint>{say(REASONS, 'EARLIER')}</Hint>}
      <Sources list={r.sources} />
    </div>
  )
}

/** Nothing covers the movement: a person can ask for a review, the app never takes the ordinary release instead */
function NoRoute({ m }: { m: Opened }) {
  const [note, setNote] = useState('')
  return (
    <div style={{ ...pad, display: 'grid', gap: 8 }}>
      <Hint>No route covers this movement. A second person has to say which way is right.</Hint>
      <Input
        aria-label="Question for the reviewer"
        placeholder="Question for the reviewer"
        value={note}
        maxLength={1000}
        onChange={e => setNote(e.target.value)}
      />
      <div>
        <Btn small disabled={m.busy || !note.trim()} onClick={() => void m.step('REVIEW_ASKED', note)}>
          ASK FOR A LEGAL REVIEW
        </Btn>
      </div>
    </div>
  )
}

export function RoutePart({ m }: { m: Opened }) {
  const { file, routes, state } = m.file
  return (
    <>
      <Movement key={file.id} m={m} />
      <Card title="2. ROUTES THAT FIT">
        <ExportHow m={m} />
        {!file.use_code && (
          <div style={pad}>
            <Hint>
              Answer the question above and save it. The routes that fit are shown here, each with its reason.
            </Hint>
          </div>
        )}
        {file.use_code && !routes.length && state !== 'REVIEW' && <NoRoute m={m} />}
        {routes.map(r => (
          <Candidate key={`${file.id} ${r.code} ${file.purpose ?? ''}`} m={m} r={r} />
        ))}
      </Card>
      <RulesOfFile file={file.id} at={m.file} may={m.home.may_prepare} flash={m.flash} />
    </>
  )
}
