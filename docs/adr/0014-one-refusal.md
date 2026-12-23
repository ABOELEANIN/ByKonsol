# 0014. One answer when a server route says no

Status: accepted, 2026-12-23

## Context

A server route that refused something answered in four ways: `{ error }`, `{ ok: false, error }`, `{ ok: false }` without a
reason, and `{ ok: false, detail }`. Each screen had to know which one its route used.

## Decision

`refuse(error, status, more?)` in `src/infra/http/refuse.ts` is the one way to say no. The answer is always
`{ ok: false, error }` with a status of 400 or more. `more` holds what a caller needs beside the sentence, such as the code
`mail_off`. The new answer contains everything the old ones had, so no caller had to change.

The ESLint rule `local/one-refusal` refuses an answer with an `error` or a status of 400 or more that is written by hand.

Two routes answer in plain text on purpose: the WhatsApp webhook, because Meta reads it, and the export of integration data,
because the browser shows a refused download to the person as it is.

## Consequences

`tests/unit/routeRefusals.test.ts` calls every route as a visitor who is not signed in and checks the shape of the answer.
A result that is not a refusal keeps its own shape, for example a connection test that found the provider down.
