'use client'
import { useMemo, useState } from 'react'
import { useRouter } from '@/shared/lib/nav'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { flowBuild } from '../data/flow'
import { templateCreate } from '../data/templates'
import { Btn, C, Drawer, Field, Input, Select, errMsg, mono, useToast } from '@/shared/ui/kit'
import { RECIPES } from './FlowAI'

interface Company {
  id: string
  name: string
  company_type: string | null
  is_platform: boolean
}
interface Module {
  id: string
  code: string
  name: string
}
interface Tpl {
  id: string
  name: string
  tenant_id: string
  is_default: boolean
  module_code: string
  company: string
}

/** Puts a ready-made workflow into a new template; answers why that did not work. */
async function buildReadyMade(supabase: Db, template: string, recipe: string) {
  const r = RECIPES.find(x => x.id === recipe)!
  const { error } = await flowBuild(supabase, {
    p_template: template,
    p_spec: r.spec,
    p_replace: true,
    p_summary: `started from the ready-made “${r.name}” workflow`,
  })
  return error ? errMsg(error) : ''
}

const chip = (on: boolean, label: string, hint: string, click: () => void) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={click}
    style={{
      flex: 1,
      textAlign: 'start',
      cursor: 'pointer',
      padding: '10px 12px',
      borderRadius: 6,
      border: `1px solid ${on ? C.blue : C.border}`,
      background: on ? `${C.blue}18` : 'transparent',
    }}
  >
    <div style={{ fontSize: 14, color: on ? C.text : C.sec, fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 13, color: C.muted, marginTop: 2 }}>{hint}</div>
  </button>
)

type RecipeProps = { recipe: string; setRecipe: (id: string) => void; suggest: (name: string) => void }
const RecipeField = ({ recipe, setRecipe, suggest }: RecipeProps) => (
  <Field label="READY-MADE WORKFLOW" required>
    <Select
      value={recipe}
      onChange={v => {
        setRecipe(v)
        const r = RECIPES.find(x => x.id === v)
        if (r) suggest(r.name)
      }}
      options={RECIPES.map(r => ({ value: r.id, label: `${r.name}${r.ai ? ' (AI)' : ''}` }))}
    />
    <div style={{ fontSize: 13, color: C.muted, marginTop: 4 }}>{RECIPES.find(r => r.id === recipe)?.hint}</div>
  </Field>
)

type Start = 'blank' | 'copy' | 'recipe'
function StartChoice({ start, setStart }: { start: Start; setStart: (s: Start) => void }) {
  return (
    <div className="byk-choices" style={{ display: 'flex', gap: 8 }}>
      {chip(start === 'blank', 'Blank', 'Empty map; add phases and steps yourself', () => setStart('blank'))}
      {chip(start === 'copy', 'Copy a template', 'Phases, steps, forms and links are copied', () => setStart('copy'))}
      {chip(start === 'recipe', 'Ready-made workflow', 'Invoice approval, import clearance, RFQ, triage…', () =>
        setStart('recipe'),
      )}
    </div>
  )
}

function OwnerField({
  company,
  companies,
  choose,
}: {
  company: string
  companies: Company[]
  choose: (id: string) => void
}) {
  return (
    <Field label="ORGANIZATION" required>
      <Select
        value={company}
        onChange={choose}
        options={companies.map(c => ({
          value: c.id,
          label: c.name,
          group: c.is_platform
            ? 'PLATFORM'
            : c.company_type === 'customer'
              ? 'PORTAL CUSTOMERS'
              : 'EXTERNAL ORGANIZATIONS',
        }))}
      />
    </Field>
  )
}

function CopyField({
  copyFrom,
  copyable,
  choose,
}: {
  copyFrom: string
  copyable: Tpl[]
  choose: (id: string) => void
}) {
  return (
    <Field label="TEMPLATE TO COPY" required>
      <Select
        value={copyFrom}
        placeholder="Choose a template…"
        onChange={choose}
        options={copyable.map(t => ({
          value: t.id,
          label: `${t.module_code} · ${t.name}`,
          group: t.is_default ? 'STANDARD' : t.company.toUpperCase(),
        }))}
      />
    </Field>
  )
}

/** "+ NEW TEMPLATE": start a process map from scratch, or as a copy of an existing template. */
export default function NewTemplate({
  companies,
  modules,
  templates,
  myCompany,
  isPlatformAdmin,
}: {
  companies: Company[]
  modules: Module[]
  templates: Tpl[]
  myCompany: string
  isPlatformAdmin: boolean
}) {
  const supabase = createClient()
  const router = useRouter()
  const { flash, node } = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [company, setCompany] = useState(myCompany)
  const [start, setStart] = useState<Start>('blank')
  const [recipe, setRecipe] = useState(RECIPES[0].id)
  const [copyFrom, setCopyFrom] = useState('')
  const [module, setModule] = useState('')
  const [name, setName] = useState('')
  const [suggested, setSuggested] = useState('')
  const [desc, setDesc] = useState('')

  // You can copy the standard templates, or any template of the company the new one belongs to
  const copyable = useMemo(
    () => templates.filter(t => isPlatformAdmin || t.is_default || t.tenant_id === company),
    [templates, company, isPlatformAdmin],
  )
  const source = templates.find(t => start === 'copy' && t.id === copyFrom)
  const moduleHint = source ? `Same as copied template (${source.module_code})` : 'Choose a module…'

  /** Proposes a name; a name that was typed stays. */
  function suggest(proposal: string) {
    if (name.trim() && name !== suggested) return
    setName(proposal)
    setSuggested(proposal)
  }

  function reset() {
    setStart('blank')
    setCopyFrom('')
    setModule('')
    setName('')
    setDesc('')
    setCompany(myCompany)
  }

  async function create() {
    setBusy(true)
    const { data, error } = await templateCreate(supabase, {
      p_company: company,
      p_module: module || null,
      p_name: name.trim(),
      p_description: desc.trim() || null,
      p_copy_from: (start === 'copy' && copyFrom) || null,
    })
    const notBuilt = !error && start === 'recipe' ? await buildReadyMade(supabase, data, recipe) : ''
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    setOpen(false)
    reset()
    if (notBuilt) {
      // the new template stands in the list without its workflow; opening it would take the reason off the screen
      flash(notBuilt, false)
      router.refresh()
    } else router.push(`/templates/${data}`)
  }

  function copy(v: string) {
    setCopyFrom(v)
    const t = templates.find(x => x.id === v)
    if (!t) return
    suggest(`${t.name} (copy)`)
    setModule(modules.find(m => m.code === t.module_code)?.id || '')
  }

  const ready = name.trim() && company && (start === 'copy' ? !!copyFrom : !!module)
  return (
    <>
      {node}
      <Btn
        onClick={() => {
          reset()
          setOpen(true)
        }}
      >
        + NEW TEMPLATE
      </Btn>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        kicker="PROCESS TEMPLATES"
        title="NEW TEMPLATE"
        footer={
          <>
            <Btn variant="ghost" color={C.muted} onClick={() => setOpen(false)}>
              CANCEL
            </Btn>
            <Btn disabled={busy || !ready} onClick={create}>
              {busy ? 'CREATING…' : 'CREATE AND OPEN'}
            </Btn>
          </>
        }
      >
        {isPlatformAdmin && (
          <OwnerField
            {...{ company, companies }}
            choose={v => {
              setCompany(v)
              setCopyFrom('')
            }}
          />
        )}
        <Field label="START FROM">
          <StartChoice {...{ start, setStart }} />
        </Field>
        {start === 'recipe' && <RecipeField {...{ recipe, setRecipe, suggest }} />}
        {start === 'copy' && <CopyField {...{ copyFrom, copyable }} choose={copy} />}
        <Field label="MODULE" required={start !== 'copy'}>
          <Select
            value={module}
            placeholder={moduleHint}
            onChange={setModule}
            options={modules.map(m => ({ value: m.id, label: `${m.code} · ${m.name}` }))}
          />
        </Field>
        <Field label="NAME" required>
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g. Standard Foreign Inbound — Sea"
          />
        </Field>
        <Field label="DESCRIPTION">
          <Input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Optional" />
        </Field>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>
          AFTER CREATING, THE TEMPLATE OPENS SO YOU CAN BUILD ITS PHASES AND STEPS.
        </div>
      </Drawer>
    </>
  )
}
