import { errMsg } from './kit'

export const GONE = 'This row was changed or deleted by somebody else. Reload the page.'

/** Why a row was not changed or deleted, for the person; empty when it was. Ask for the changed rows: the database refuses a row
 *  that is gone, or not this person's to change, without an error. */
export const refusal = ({ error, data }: { error: unknown; data?: unknown }): string =>
  error ? errMsg(error) : Array.isArray(data) && !data.length ? GONE : ''
