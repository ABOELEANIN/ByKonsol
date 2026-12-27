/** The modes of transport, as in Master Data (md.mot) */
export const MOT_LABEL: Record<string, string> = {
  SEA: 'Sea',
  AIR: 'Air',
  ROAD: 'Road',
  RAIL: 'Rail',
  EXPRESS: 'Express',
}
/** The buttons that filter a list by mode of transport */
export const MODES: (readonly [mode: string, name: string])[] = [['', 'All'], ...Object.entries(MOT_LABEL)]
