/** What our routes answer: ok, an error text, and whatever else the route sends. */
export type PostAnswer = { ok: boolean; error?: string; [key: string]: unknown }

/** POST JSON to one of our own routes. Always answers; a dropped connection becomes a plain message. */
export async function post(url: string, body: object = {}): Promise<PostAnswer> {
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const j = await r.json()
    return { ...j, ok: r.ok && j?.ok !== false }
  } catch {
    return { ok: false, error: 'No connection. Please try again' }
  }
}
