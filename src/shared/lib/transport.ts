/** How a journey goes, one word for each code of the database */
export const MOT_LABEL: Record<string, string> = {
  SEA: 'Sea',
  AIR: 'Air',
  ROAD: 'Road',
  RAIL: 'Rail',
  EXPRESS: 'Express',
}
/** A master category of the modes of transport, from Master Data (md.mtc) */
export type Category = { code: string; name: string }
/** The code and the name of a category; only the code when the list does not have it */
export const categoryText = (list: Category[], code: string) =>
  [code, list.find(c => c.code === code)?.name].filter(Boolean).join(' ')
