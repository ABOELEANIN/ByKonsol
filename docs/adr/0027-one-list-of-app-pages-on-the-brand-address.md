# 0027. The brand address passes on the pages of the app, and nothing else

- Status: Accepted
- Date: 2026-12-26

## Context

`bykonsol.app` belongs to the brand; MyLogistics is one product and lives on `mylogistics.bykonsol.app`. A rule in `next.config.js` sent every page of the
brand address to the product. A page of the brand could never exist there, and a wrong address looked like a page of the app.

## Decision

`src/infra/http/oldAddress.ts` holds the list of app pages that people may still have as a link. On the brand address only those are passed on (307), with
their query, without anything that looks like a key or a code. The first page is served in place, and every other page answers "Not found". The first
address of the app on Vercel keeps passing on everything it did before.

## Other ways looked at

- **A list of brand pages that are not passed on.** Every new brand page would have to be added there first, and a forgotten one would lead to the app.
- **A lasting redirect (308).** Browsers keep it, and the brand could not take a page back.

## Consequences

- A new page of the app needs no entry: nobody has an old link to it.
- What the brand address shows on its first page is a decision of the owner, not of this rule.
