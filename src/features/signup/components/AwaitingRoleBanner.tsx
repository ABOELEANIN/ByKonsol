'use client'
// Shown to a person who registered their company until the Portal Super Admin gives them their role.
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { C, exo } from '@/shared/ui/kit'
import { recordOf } from '@/shared/lib/answers'
import { signupMe, type SignupMe } from '../data/signup'

const KEY = 'byk_no_signup'

export default function AwaitingRoleBanner() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    // Most internal users never registered a company: ask once per tab
    try {
      if (sessionStorage.getItem(KEY)) return
    } catch {}
    signupMe(createClient()).then(({ data, error }) => {
      if (error) return
      const waiting = !!recordOf<SignupMe>(data)?.awaiting_role
      setShow(waiting)
      try {
        if (!waiting) sessionStorage.setItem(KEY, '1')
      } catch {}
    })
  }, [])
  if (!show) return null
  return (
    <div
      role="status"
      style={{
        margin: '16px 32px 0',
        border: `1px solid ${C.blue}`,
        borderRadius: 6,
        padding: '12px 16px',
        fontFamily: exo,
        fontSize: 14,
        lineHeight: 1.5,
        color: C.text,
      }}
    >
      <strong>Welcome to MyLogistics.</strong>{' '}
      <span>
        Have a look around. ByKONSOL will soon make you Logistics Manager or Logistics Director, and then you can set up
        your organization.
      </span>
    </div>
  )
}
