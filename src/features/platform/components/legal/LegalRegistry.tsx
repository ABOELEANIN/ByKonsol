'use client'
import { plural } from '@/shared/lib/format'
import type { Db } from '@/infra/supabase/types'
import { lexInstrument, lexSearch } from '../../data/platform'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Badge, Btn, C, Drawer, Empty, Input, Select, Td, Th, errMsg, exo, mono } from '@/shared/ui/kit'
import { LegalRow, DOMAIN_NAMES, STATUS_COLOR, TIER_COLOR, when, day, Link } from './legal-shared'
import { unread } from '@/shared/lib/answers'
import { Waiting } from '@/shared/ui/NoAnswer'
import { pressRow } from '@/shared/ui/press'
import { useLocale } from '@/infra/i18n/client'

/** The English title is translated on the screen; an Arabic reader has the official title already */
const EnglishTitle = ({ i }: { i: LegalRow }) => {
  const official = useLocale() === 'ar' && !!i.title_ar
  return i.title_en && !official ? <div>{i.title_en}</div> : null
}

export function Registry({ supabase, open }: { supabase: Db; open: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [year, setYear] = useState('')
  const [status, setStatus] = useState('')
  const [domain, setDomain] = useState('')
  const [res, setRes] = useState<{ total: number; rows: LegalRow[] } | null>(null)
  const [failed, setFailed] = useState('')
  const asked = useRef(0)
  const run = useCallback(async () => {
    const mine = ++asked.current // the answer of an earlier search may come last: only the newest counts
    const { data, error } = await lexSearch(supabase, {
      p_q: q || null,
      p_year: year ? Number(year) : null,
      p_type: null,
      p_status: status || null,
      p_domain: domain || null,
      p_limit: 100,
      p_offset: 0,
    })
    if (mine !== asked.current) return
    setFailed(error ? errMsg(error) : '')
    if (!error) setRes(data)
  }, [supabase, q, year, status, domain])
  useEffect(() => {
    run()
  }, [run])
  return (
    <>
      <div
        style={{
          padding: '12px 16px',
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          borderBottom: `1px solid ${C.border}`,
        }}
      >
        <Input
          placeholder="Number, id or title (AR / EN / FR)"
          value={q}
          onChange={e => setQ(e.target.value)}
          style={{ flex: '1 1 240px' }}
        />
        <Input
          placeholder="Year"
          value={year}
          onChange={e => setYear(e.target.value.replace(/\D/g, ''))}
          style={{ width: 90 }}
        />
        <Select
          value={status}
          onChange={setStatus}
          placeholder="Any status"
          style={{ width: 170 }}
          options={Object.keys(STATUS_COLOR).map(s => ({ value: s, label: s.replace(/_/g, ' ') }))}
        />
        <Select
          value={domain}
          onChange={setDomain}
          placeholder="Any domain"
          style={{ width: 220 }}
          options={Object.entries(DOMAIN_NAMES).map(([k, v]) => ({ value: k, label: `${k} · ${v}` }))}
        />
      </div>
      {failed || !res ? (
        <Waiting why={failed} again={run} />
      ) : res.rows.length === 0 ? (
        <Empty>NO INSTRUMENTS MATCH</Empty>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <Th>INSTRUMENT</Th>
                <Th>TITLE</Th>
                <Th>STATUS</Th>
                <Th>DOMAIN</Th>
                <Th>DEPTH</Th>
                <Th>SOURCE</Th>
                <Th>VERIFIED</Th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map(r => (
                <tr key={r.inst_id} {...pressRow(() => open(r.inst_id))} style={{ cursor: 'pointer' }}>
                  <Td>
                    <span style={{ fontFamily: mono, fontSize: 12 }}>{r.inst_id}</span>
                  </Td>
                  <Td>
                    {r.title_ar && (
                      <div dir="rtl" lang="ar" style={{ textAlign: 'right' }}>
                        {r.title_ar}
                      </div>
                    )}
                    <EnglishTitle i={r} />
                    {!r.title_ar && !r.title_en && r.title_fr && <div lang="fr">{r.title_fr}</div>}
                  </Td>
                  <Td>
                    <Badge color={STATUS_COLOR[r.status]}>{r.status.replace(/_/g, ' ')}</Badge>
                  </Td>
                  <Td>{(r.domain_tags || []).join(' ') || 'P6'}</Td>
                  <Td>{r.depth === 2 ? r.coverage.replace('_', ' ') : 'registry'}</Td>
                  <Td>
                    <Badge color={TIER_COLOR[r.source_tier]}>TIER {r.source_tier}</Badge> {r.confidence}
                  </Td>
                  <Td>{day(r.last_verified)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ padding: '8px 16px', fontFamily: exo, fontSize: 12, color: C.faint }}>
            {res.rows.length} of {res.total} shown
          </div>
        </div>
      )}
    </>
  )
}

type One = { i: LegalRow }
const Titles = ({ i }: One) => (
  <>
    {i.title_ar && (
      <div dir="rtl" lang="ar" style={{ fontSize: 17, textAlign: 'right' }}>
        {i.title_ar}
      </div>
    )}
    <EnglishTitle i={i} />
    {i.title_fr && (
      <div lang="fr" style={{ color: C.sec }}>
        {i.title_fr}
      </div>
    )}
  </>
)
const Badges = ({ i }: One) => (
  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
    <Badge color={STATUS_COLOR[i.status]}>{i.status.replace(/_/g, ' ')}</Badge>
    <Badge color={TIER_COLOR[i.source_tier]}>
      TIER {i.source_tier} · {i.confidence}
    </Badge>
    <Badge>governing text: {i.authoritative_lang}</Badge>
    {(i.domain_tags || []).map((t: string) => (
      <Badge key={t} color={C.purple}>
        {t} · {DOMAIN_NAMES[t]}
      </Badge>
    ))}
  </div>
)
/** How an instrument is tied to others */
const LINKS = [
  ['amends', 'Amends'],
  ['amended_by', 'Amended by'],
  ['repeals', 'Repeals'],
  ['repealed_by', 'Repealed by'],
] as const
const Issued = ({ i }: One) => (
  <div style={{ color: C.sec, fontSize: 13, lineHeight: 1.7 }}>
    Issued by {i.issuing_body || '—'} · Gazette {i.gazette_issue || '—'} of {day(i.gazette_date)} · In effect{' '}
    {day(i.effective_date)}
    {LINKS.map(
      ([key, label]) =>
        !!i[key]?.length && (
          <div key={key}>
            {label}: {i[key].join(', ')}
          </div>
        ),
    )}
  </div>
)
const Sources = ({ i }: One) => (
  <div>
    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 4 }}>SOURCES</div>
    {(i.source_urls || []).map((u: string) => (
      <div key={u}>
        <Link href={u} />
      </div>
    ))}
  </div>
)
const NoteText = ({ text }: { text: string }) => {
  const translated = useLocale() !== 'en'
  const [original, setOriginal] = useState(false)
  return (
    <>
      {translated && (
        <div style={{ color: C.faint, fontSize: 12, marginBottom: 6 }}>
          <span>Translated by AI. Only the official text of the law counts.</span>{' '}
          <Btn small variant="ghost" onClick={() => setOriginal(!original)}>
            {original ? 'SHOW TRANSLATION' : 'SHOW ENGLISH TEXT'}
          </Btn>
        </div>
      )}
      <div
        key={String(original)}
        translate={original ? 'no' : undefined}
        dir={original ? 'ltr' : 'auto'}
        style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 13 }}
      >
        {text}
      </div>
    </>
  )
}
const FullText = ({ note }: { note: LegalRow['note'] }) => (
  <div>
    <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 4 }}>FULL-TEXT NOTE</div>
    {note ? (
      <NoteText text={typeof note === 'string' ? note : note.body_md} />
    ) : (
      <span style={{ color: C.faint, fontSize: 13 }}>Registry only so far.</span>
    )}
  </div>
)
const Changes = ({ rows }: { rows: LegalRow[] }) =>
  rows.length > 0 && (
    <div>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginBottom: 4 }}>CHANGES</div>
      {rows.map(c => (
        <div key={c.id} style={{ fontSize: 13, marginBottom: 6 }}>
          {day(c.at)} · {c.kind} · {c.summary} <Link href={c.url}>source</Link>
        </div>
      ))}
    </div>
  )

export function Instrument({ supabase, id, onClose }: { supabase: Db; id: string; onClose: () => void }) {
  const [d, setD] = useState<LegalRow | null>(null)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    setFailed('')
    const answer = await lexInstrument(supabase, { p_inst: id })
    setFailed(unread(answer))
    setD(answer.data)
  }, [supabase, id])
  useEffect(() => {
    load()
  }, [load])
  const i = d?.current
  return (
    <Drawer open onClose={onClose} kicker="INSTRUMENT" title={id} width={680}>
      {!i ? (
        <Waiting why={failed} again={load} />
      ) : (
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 14, fontFamily: exo, fontSize: 14, color: C.text }}
        >
          <Titles i={i} />
          <Badges i={i} />
          <Issued i={i} />
          <Sources i={i} />
          <FullText note={d.note} />
          <Changes rows={d.changes} />
          <div style={{ fontSize: 12, color: C.faint }}>
            {plural(d.history.length, 'registry line')} · first seen {day(i.first_seen)} · last verified{' '}
            {when(i.last_verified)}
          </div>
        </div>
      )}
    </Drawer>
  )
}
