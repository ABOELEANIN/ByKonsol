/** Day and time of an e-mail, in the language of the browser. */
export const when = (s: string | null) =>
  s ? new Date(s).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
