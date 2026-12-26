import { MasterView } from '@/features/master-data'

export default async function MasterDataPage(props: { searchParams?: Promise<{ t?: string; q?: string }> }) {
  const searchParams = await props.searchParams
  return <MasterView title="MASTER DATA" color="#8844F5" searchParams={searchParams} />
}
