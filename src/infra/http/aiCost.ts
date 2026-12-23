type Usage = { input: number; output: number }

/** The size of a question and its answer, in the words of either service. */
export const tokensOf = (u: Partial<Record<string, number>>): Usage => ({
  input: u.input_tokens ?? u.prompt_tokens ?? 0,
  output: u.output_tokens ?? u.completion_tokens ?? 0,
})

/** US dollars per million tokens read and written (platform.claude.com, pricing, 23 Dec 2026). The first match counts. */
const PRICES: [RegExp, number, number][] = [
  [/haiku-[34]/, 1, 5],
  [/haiku/, 0.1, 0.5],
  [/sonnet-4/, 3, 15],
  [/sonnet/, 2, 10],
  [/opus-4-[5-9]/, 5, 25],
  [/opus-4/, 15, 75],
  [/opus-5($|-\d{8})/, 5, 25],
  [/opus/, 4, 20],
  [/(fable|mythos)-5-2/, 8, 40],
  [/fable|mythos/, 10, 50],
]
/** A model that is not in the list counts as an expensive one, so a limit is never passed unseen. */
const UNKNOWN = [null, 15, 75] as const

/** What this many tokens cost with this model, in US dollars. */
export function aiCost(model: string, { input, output }: Usage) {
  const name = model.toLowerCase().replaceAll('.', '-')
  const [, read, write] = PRICES.find(([re]) => re.test(name)) ?? UNKNOWN
  // the newest Haiku costs five times as much when more than 100,000 tokens are read
  const times = read === 0.1 && input > 100_000 ? 5 : 1
  return Math.round(input * read * times + output * write * times) / 1e6
}

/** The most a question can cost before it is asked: about four letters are a token; a file counts as at most 50,000. */
export const aiCostAtMost = (model: string, body: { max_tokens?: unknown }) =>
  aiCost(model, {
    input: Math.min(50_000, Math.ceil(JSON.stringify(body).length / 4)),
    output: Number(body.max_tokens) || 4000,
  })
