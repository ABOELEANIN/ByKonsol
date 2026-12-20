import MasterView from '@/components/master/MasterView'

// Locations come from Master Data only.
export default async function LocationsPage(props: { searchParams?: Promise<{ t?: string; q?: string }> }) {
  const searchParams = await props.searchParams
  return (
    <MasterView
      title="LOCATIONS"
      color="#60A5FA"
      searchParams={searchParams}
      note="Master Data · sites, ports and countries"
      only={['LOC', 'LTY', 'STY', 'CNT', 'UNL']}
    />
  )
}
