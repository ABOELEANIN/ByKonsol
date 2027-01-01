import { redirect } from '@/infra/http/open'
import { providerPerson } from '@/features/providers/server'

/** The first portal of this service provider */
export default async function ProviderPage() {
  redirect((await providerPerson()).first)
}
