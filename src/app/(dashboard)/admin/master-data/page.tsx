import MasterView from '@/components/master/MasterView'

export default async function MasterDataPage(props: { searchParams?: Promise<{ t?: string; q?: string }> }) {
  const searchParams = await props.searchParams;
  return <MasterView title="MASTER DATA" color="#A855F7" searchParams={searchParams} />
}
