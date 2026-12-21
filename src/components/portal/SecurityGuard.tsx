'use client'
// Security guard (2026-12-17), mounted once in the dashboard layout.
// Two-step sign-in is REQUIRED (2026-12-21) for Super Admin, Portal Admin, Logistics Director and
// Logistics Manager: without a verified authenticator app they are sent to /security until they set one up.
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export const MFA_ROLES = ['super_admin', 'portal_admin', 'logistics_director', 'logistics_manager']

export default function SecurityGuard({ role }: { role?: string | null; k?: string }) {
  const [supabase] = useState(() => createClient())
  const pathname = usePathname()
  const router = useRouter()

  // two-step sign-in is required for these roles: send them to the set-up page until it is on
  useEffect(() => {
    if (!role || !MFA_ROLES.includes(role) || pathname === '/security') return
    supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (error) return
      if (!(data?.totp || []).some((f: any) => f.status === 'verified')) router.replace('/security?required=1')
    })
  }, [supabase, router, role, pathname])

  return null
}
