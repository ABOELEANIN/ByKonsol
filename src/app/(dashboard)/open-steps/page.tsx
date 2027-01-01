import { redirect } from '@/infra/http/open'
import { StepsClient } from '@/features/steps'
import { getMe } from '@/infra/session/me'

// OPEN STEPS (docs/adr/0088): what every team of the organization has to do now. The database decides which steps a person sees.
export default async function OpenStepsPage() {
  if (!(await getMe())) redirect('/login')
  return <StepsClient />
}
