import { errorText } from './format'

// Database functions answer with JSON, whose shape the generated types cannot know. These two are the only place where such an
// answer gets its type. They check the outer shape, so a screen gets an empty list or null instead of something it cannot read.

/** The rows of a list answer; an empty list when the answer is anything but a list. */
export const rowsOf = <T>(data: unknown): T[] => (Array.isArray(data) ? (data as T[]) : [])

/** A single record; null when the answer is empty or not a record. */
export const recordOf = <T extends object>(data: unknown): T | null =>
  data !== null && typeof data === 'object' && !Array.isArray(data) ? (data as T) : null

/** Why a save did not work, for the person; empty when it did. Ask for the saved rows: none back means that it was not allowed. */
export const whyNot = ({ error, data }: { error: { message: string } | null; data?: unknown }): string =>
  error ? error.message || 'Not saved' : Array.isArray(data) && !data.length ? 'Not saved' : ''

/** The data a page cannot do without. A read that failed must not look like "there is nothing yet": the page says so (src/app/error.tsx). */
export const needed = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message)
  return data
}

/** Why one of these questions got no answer, for the person; empty when all did. */
export const unread = (...answers: ({ error: { message: string } | null } | undefined)[]): string => {
  const failed = answers.find(a => a?.error)
  return failed ? errorText(failed.error) || 'Something went wrong' : ''
}
