import { NextResponse } from 'next/server'

/**
 * The one answer of a server route that says no: `{ ok: false, error }` and a status of 400 or more (ADR 0014).
 * `error` is the sentence for the person; `more` holds what a caller needs beside it, such as a code.
 */
export const refuse = (error: string, status: number, more: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error, ...more }, { status })
