'use client'
// MY PROFILE (20 Dec 2026): own account details, change own password, security links.
// Always the real signed-in person (public.fn_my_profile uses auth.uid()), never the person being acted as.
import { RecoveryEmailPanel } from '@/features/signup'
import { C, PageHeader, exo, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { PasswordCard } from './PasswordCard'
import { DetailsCard, Notice, SecurityCard } from './ProfileParts'
import { useProfile } from './useProfile'

export default function ProfileClient({
  superAdminOf,
}: {
  /** The organization of the Super Admin; empty for others */ superAdminOf?: string
}) {
  const { flash, node } = useToast()
  const m = useProfile(flash, superAdminOf)
  const { p, loading, why } = m
  return (
    <div style={{ padding: '24px 32px', maxWidth: 980 }}>
      {node}
      <PageHeader kicker="MY ACCOUNT" title="MY PROFILE" sub="YOUR DETAILS, YOUR PASSWORD AND YOUR SIGN-IN SECURITY" />
      {loading && <div style={{ fontFamily: exo, color: C.sec, fontSize: 14 }}>Loading…</div>}
      {!p && <NoAnswer why={why} again={m.load} />}
      {!loading && !p && !why && (
        <div style={{ fontFamily: exo, color: C.sec, fontSize: 14 }}>
          Your profile could not be found. Ask your Portal Admin.
        </div>
      )}
      {p && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {p.acting && (
            <Notice>
              You are acting as another user. This page shows your own account. Stop acting as another user before
              changing your profile or password.
            </Notice>
          )}
          {p.must_change_password && (
            <Notice>Your password was set by an admin. Please choose your own password below.</Notice>
          )}
          <DetailsCard m={m} p={p} />
          <PasswordCard p={p} readOnly={m.readOnly} flash={flash} onChanged={m.read} />
          <RecoveryEmailPanel disabled={m.readOnly} />
          <SecurityCard p={p} />
        </div>
      )}
    </div>
  )
}
