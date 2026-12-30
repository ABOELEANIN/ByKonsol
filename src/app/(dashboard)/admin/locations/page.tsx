import { MasterView } from '@/features/master-data'
import { SitesWithoutPlace } from '@/features/master-data/sites'

// Locations come from Master Data only.
export default async function LocationsPage(props: { searchParams?: Promise<{ t?: string; q?: string }> }) {
  const searchParams = await props.searchParams
  return (
    <MasterView
      title="LOCATIONS & SITES"
      color="#60A5FA"
      searchParams={searchParams}
      note="Master Data · sites, ports and countries"
      above={<SitesWithoutPlace />}
      only={['LOC', 'LTY', 'STY', 'CNT', 'UNL']}
    />
  )
}
