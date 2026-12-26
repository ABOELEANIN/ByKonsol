export const font = "'Poppins',sans-serif"

const moduleColor: Record<string, string> = {
  FOU: '#129AF1',
  FIN: '#8844F5',
  LOU: '#22C55E',
  LIN: '#F97316',
}
/** The colour of a shipment: that of its module. */
export const colorOf = (module: string | null) => moduleColor[module ?? ''] ?? '#129AF1'

/** The reference of a shipment, or the first signs of its id. */
export const titleOf = (reference: string | null, id: string) => reference || id.slice(0, 8).toUpperCase()
