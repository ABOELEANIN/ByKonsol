import { redirect } from '@/infra/http/open'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { getLocale } from '@/infra/i18n/server'
import { OnboardingClient } from '@/features/signup'
import { formCountries } from '@/features/signup/server'

export const dynamic = 'force-dynamic'

/** A signed-in person without a company registers one here */
export default async function OnboardingPage() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect('/login')
  return <OnboardingClient countries={await formCountries(createAdminClient(), await getLocale())} />
}
