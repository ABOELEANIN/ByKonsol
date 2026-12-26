# 0032. Customs offices and readings of the law come from a named source

- Status: Accepted
- Date: 2026-12-26

## Context

What a customs office or a port may do is unknown for most places, and the app blocks a declaration there. Typing "yes" for each place is slow and leaves
no proof. In the same way a legal source was read again without a trace of when, where, and what was found.

## Decision

- **A published list is brought in as a whole**: who published it, when, where it can be read, and its rows (`md.office_list`,
  `md.office_list_row`). Each row is compared with what is known first. A portal admin other than the person who brought it in approves it, or takes
  it back. An empty answer stays "nobody has said", and the block stays.
- **A reading is not a confirmation.** `cst.reg_check` keeps the day, the address and what was found: the same, a change ahead, changed, not found or
  not reached. The confirmation of the owner and the signature of a professional are kept apart from it and from each other.

## Other ways looked at

- **Filling the gaps from general knowledge.** Then a guess would open a declaration.
- **Watching the pages of the authorities by a program.** The most important site did not answer on the day it was tried.

## Consequences

- No list was brought in with the release: none was found that could be read. The places stay blocked until somebody has one.
