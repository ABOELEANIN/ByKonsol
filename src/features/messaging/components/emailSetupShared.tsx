'use client'

import { Badge, C } from '@/shared/ui/kit'

export type Kind = 'shared' | 'personal'

export type Mailbox = {
  id: string
  function_id?: string
  email_address: string
  display_name: string | null
  provider: string
  imap_host: string | null
  imap_port: number | null
  imap_use_ssl: boolean | null
  smtp_host: string | null
  smtp_port: number | null
  smtp_use_ssl: boolean | null
  username: string | null
  sync_status: 'pending' | 'ok' | 'error'
  sync_error: string | null
  last_synced_at: string | null
  is_active: boolean
}

export type Dept = { id: string; name: string; display_order: number; is_active?: boolean | null }

export type Func = {
  id: string
  name: string
  module_code: string | null
  department_id: string | null
  display_order: number
  is_active: boolean | null
}

export type Preset = {
  key: string
  label: string
  imap: [string, number, boolean]
  smtp: [string, number, boolean]
  note?: string
}

export const PRESETS: Preset[] = [
  {
    key: 'custom',
    label: 'Organization email (custom domain / cPanel / Plesk)',
    imap: ['', 993, true],
    smtp: ['', 465, true],
    note: 'Ask your IT or hosting provider for the IMAP and SMTP server names. They are often mail.yourdomain.com.',
  },
  {
    key: 'gmail',
    label: 'Gmail or Google Workspace (app password)',
    imap: ['imap.gmail.com', 993, true],
    smtp: ['smtp.gmail.com', 465, true],
    note: 'Turn on 2-Step Verification in your Google account, then create an app password at myaccount.google.com/apppasswords and paste it below. Your normal Gmail password will not work.',
  },
  {
    key: 'outlook',
    label: 'Outlook / Microsoft 365 (app password)',
    imap: ['outlook.office365.com', 993, true],
    smtp: ['smtp.office365.com', 587, false],
    note: 'Your Microsoft 365 admin must allow IMAP and SMTP sign-in for this mailbox. Use an app password if the account has multi-factor sign-in.',
  },
  { key: 'zoho', label: 'Zoho Mail', imap: ['imap.zoho.com', 993, true], smtp: ['smtp.zoho.com', 465, true] },
]

export const ago = (t: string | null) => {
  if (!t) return 'never'
  const s = Math.round((Date.now() - new Date(t).getTime()) / 1000)
  return s < 60
    ? 'just now'
    : s < 3600
      ? `${Math.floor(s / 60)} min ago`
      : s < 86400
        ? `${Math.floor(s / 3600)} h ago`
        : new Date(t).toLocaleString()
}

export function StatusChip({ m }: { m?: Mailbox | null }) {
  if (!m || !m.is_active) return <Badge color={C.faint}>NOT CONNECTED</Badge>
  if (m.sync_status === 'error') return <Badge color={C.red}>SYNC ERROR</Badge>
  if (m.sync_status === 'pending') return <Badge color={C.amber}>FIRST SYNC PENDING</Badge>
  return <Badge color={C.green}>CONNECTED</Badge>
}
