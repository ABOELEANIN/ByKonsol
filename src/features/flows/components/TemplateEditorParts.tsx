'use client'

export type Step = {
  id: string
  name: string
  description: string | null
  position: number
  is_optional: boolean
  is_external: boolean
  is_milestone?: boolean
  sla_hours: number | null
  sender_party: string | null
  lsp_role: string | null
}

export type Phase = {
  id: string
  name: string
  description: string | null
  position: number
  steps: Step[]
}

export type Template = {
  id: string
  name: string
  description: string | null
  is_default: boolean
  tenant_id: string
  module_id: string
  modules: { code: string; name: string } | null
}
