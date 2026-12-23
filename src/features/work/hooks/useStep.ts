import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import { shipmentStepDetail, stepFlow, stepForm, stepRecords } from '../data/work'
import { initialValues } from '../lib/formValues'

interface Detail {
  shipment_step_id: string
  status: string
  due_at: string | null
  started_at: string | null
  completed_at: string | null
  notes: string | null
  step_id: string
  step_name: string
  step_description: string | null
  phase_name: string
  process_name: string
  shipment_reference: string
  customer_company: string
  departments: string | null
  can_act: boolean
}
interface FormField {
  id: string
  section_name: string | null
  field_key: string
  label: string
  field_type: string
  is_required: boolean
  position: number
  default_value: string | null
  options: unknown
  master_data_table?: string | null
  layout?: unknown
}
interface Rec {
  id: string
  data: Record<string, unknown>
  submitted_at: string
  submitted_by_name: string | null
}

interface Flow {
  kind: string | null
  question: string
  outcome: string | null
}

/** One step of a shipment: what it is, its form, what was submitted, and its question in the workflow. */
export function useStep(id: string) {
  const supabase = createClient()
  const [d, setD] = useState<Detail | null>(null)
  const [fields, setFields] = useState<FormField[]>([])
  const [records, setRecords] = useState<Rec[]>([])
  const [vals, setVals] = useState<Record<string, string>>({})
  const [flow, setFlow] = useState<Flow | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState('')

  /** newForm false: the form that is being filled in stays as it is */
  const load = useCallback(
    async (newForm = true) => {
      const step = await shipmentStepDetail(supabase, { p_ss: id })
      const detail = rowsOf<Detail>(step.data)[0] ?? null
      const [form, sent, question] = detail
        ? await Promise.all([
            stepForm(supabase, { p_step: detail.step_id }),
            stepRecords(supabase, { p_ss: id }),
            stepFlow(supabase, { p_ss: id }),
          ])
        : []
      const why = unread(step, form, sent, question)
      setFailed(why)
      setLoading(false)
      if (why) return
      const shown = rowsOf<FormField>(form?.data)
      setD(detail)
      setFlow(rowsOf<Flow>(question?.data)[0] ?? null)
      setFields(shown)
      setRecords(rowsOf<Rec>(sent?.data))
      if (newForm) setVals(initialValues(shown))
    },
    [id, supabase],
  )
  useEffect(() => {
    load()
  }, [load])

  return { d, fields, records, vals, setVals, flow, loading, failed, load }
}
