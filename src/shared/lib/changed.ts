/** Said when a row is gone, or not this person's to change: the database refuses that without an error. */
export const GONE = 'This row was changed or deleted by somebody else. Reload the page.'

type Answer<T> = { data: T[] | null; error: { message: string } | null }

/** The answer to a change that asks for the changed rows (.select('id')): none back is a refusal, like any other. */
export async function changed<T>(change: PromiseLike<Answer<T>>): Promise<Answer<T>> {
  const { data, error } = await change
  return !error && !data?.length ? { data: null, error: { message: GONE } } : { data, error }
}
