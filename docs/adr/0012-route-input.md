# 0012. One way to read what callers send to a server route

Status: accepted, 2026-12-23

## Context

Every server route limited the size of its body, but checked the fields in its own way: some with patterns, some by turning
everything into text, some not at all. A new route could use a value before anything had looked at it.

## Decision

`src/infra/http/input.ts` reads the body (`readBody`), the page address (`readQuery`) and this app's cookies (`readCookie`).
A route names its fields and their kinds, and gets typed values:

```ts
const { user_id, password } = await readBody(req, { user_id: id, password: rawText })
```

- A value of the wrong kind reads as "not given", and the route answers with its own message, so callers get the answers
  they got before.
- An id that is not an id becomes the id of nothing. It is refused as "not found". It never counts as "not given", because
  for some routes "no folder" or "no conversation" is a valid choice with another result.
- No package was added: nine small readers cover all routes.

The ESLint rule `local/checked-input` refuses every other way to read input in a `route.ts`. An exception needs a reason in the
line. There are four: the workflow webhook (the sender chooses the fields), the WhatsApp webhook (the signature covers the exact
text), and two fields that are checked or cut to length further on.

## Consequences

Who may do something is still decided by the route and the database, not here. A value that is well formed but wrong, such as an
unknown code, is still refused by the database.
