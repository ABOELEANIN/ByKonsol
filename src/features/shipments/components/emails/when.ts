/** Day and time of an e-mail, in the language of the browser. */
import { momentText } from '@/shared/lib/when'
export const when = (s: string | null) =>
  s ? momentText(s, undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
