// The mail server a person typed (CWE-918): only a public address and a mail port. Server only.
import { publicLookup } from '@/infra/http/publicAddress'

export const MAIL_PORTS = { imap: [143, 993], smtp: [25, 465, 587, 2525] } as const

const refuse = (code: 'ENOTFOUND' | 'ECONNREFUSED') =>
  Object.assign(new Error(code === 'ENOTFOUND' ? 'The server name was not found' : 'Not a mail port'), { code })

/**
 * Where to connect: the checked address, with the typed name for the certificate. Connecting to the address itself means a
 * second DNS answer cannot lead somewhere else. A private address gives the same error as an unknown name.
 */
export async function mailHost(kind: keyof typeof MAIL_PORTS, host: string, port: number, lookup = publicLookup()) {
  if (!(MAIL_PORTS[kind] as readonly number[]).includes(port)) throw refuse('ECONNREFUSED')
  const name = String(host || '').trim()
  const address = await new Promise<string>((resolve, reject) =>
    lookup(name, { all: true }, (err, found) => {
      const list = Array.isArray(found) ? found : []
      const best = list.find(a => a.family === 4) || list[0]
      if (err || !best) reject(refuse('ENOTFOUND'))
      else resolve(best.address)
    }),
  )
  return { host: address, port, servername: name }
}
