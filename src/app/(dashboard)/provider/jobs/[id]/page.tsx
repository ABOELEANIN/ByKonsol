import { notFound } from 'next/navigation'
import { JobPage, type Job } from '@/features/providers'
import { providerJob } from '@/features/providers/api'
import { providerPerson } from '@/features/providers/server'
import { createClient } from '@/infra/supabase/server'
import { found, recordOf } from '@/shared/lib/answers'

export default async function ProviderJobPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  await providerPerson()
  const job = recordOf<Job>(found(await providerJob(await createClient(), id)))
  if (!job) notFound()
  return <JobPage first={job} />
}
