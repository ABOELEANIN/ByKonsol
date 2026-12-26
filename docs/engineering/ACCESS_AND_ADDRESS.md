# Address, sign-in and links

Scenario 22 of the programme V7.1. The first part is tested at every pull request, the second was seen on the live app. The two are kept apart: a test
with invented people says nothing about the live address, and an answer of the live address says nothing about the rights of a person.

MyLogistics is one product of ByKonsol. Its address is https://mylogistics.bykonsol.app, kept in one place (`src/infra/http/site.ts`) and in
`public.workflow_settings.app_url` for the links in messages.

## The way in

```mermaid
flowchart LR
  B[Bookmark, link in a message, invitation] --> M{Signed in?}
  M -- yes --> P[The page]
  M -- no --> K[The page is kept for 10 minutes: cookie byk_wanted] --> L[/login/]
  L -- password, second step, Google, page of the organization --> S[/start/] --> P
  L -- nothing was kept --> H[Start page of the person]
```

- Before release 39 a person who opened a link while signed out ended on the start page. Now the page opens, once, after the last step of the sign-in.
- Only a page of this site is kept, never the steps of the sign-in itself, and never another address, also when somebody wrote one into the cookie.
- The rights are asked again when the page opens. The cookie opens nothing by itself.

## Tested at every pull request

Step by step in [SCENARIO_EVIDENCE.md](SCENARIO_EVIDENCE.md#22-the-address-of-mylogistics-and-the-way-in): old addresses, website, password, Google, page of
the organization, invitations, first passwords, links for a new password, the second step, bookmarks, mailboxes, and organizations apart. The answers of
Google, of the mail service and of the sign-in service are played by the test. No real account outside is used.

## Seen on the live app, 26 December 2026

Before release 39. Read from the runs of the project itself, not from a browser of the author.

| What                                             | Result                                                                                                                                 | Where                                                                                    |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Sign-in page of https://mylogistics.bykonsol.app | Answers 200 with its security headers, in 0.31 s                                                                                       | [Uptime run, 02:18 UTC](https://github.com/ABOELEANIN/ByKonsol/actions/runs/51882960682) |
| Old addresses                                    | Lead to the same page of the new one, with what stands behind the question mark; their server routes stay; `www` leads to bykonsol.app | The same run                                                                             |
| Sign-in page asked every minute                  | 139 of 140 answers since midnight UTC, one broken connection, no outage                                                                | `audit.uptime_day`                                                                       |
| Links in messages                                | `app_url` is the new address; no function, job or text of the website names an old one                                                 | The live database                                                                        |
| Sign-in on the new address                       | One session was started there since the change                                                                                         | The live database, a count only                                                          |

What was found and is corrected in release 39: the check of every minute still asked an old address and followed it to the new one. The hourly run in GitHub
starts only three or four times a day, because GitHub leaves out runs; the check of every minute is the one that counts.

## Not seen live

| What                                                                                               | Who can do it                 |
| -------------------------------------------------------------------------------------------------- | ----------------------------- |
| A real sign-in with Google or LinkedIn on the new address                                          | A person with such an account |
| Connecting a real Google or Microsoft mailbox: the return address has to be registered there first | The person who sets it up     |
| A real registration and its messages, from the first page to the approval                          | The owner                     |
| The bookmark after the sign-in on the live app                                                     | After release 39 is live      |

## Going back

The app goes back to the version before in seconds ([DEPLOYMENT_RUNBOOK.md](DEPLOYMENT_RUNBOOK.md#going-back)): release 39 only adds tables and columns, so
the version before works with the new database. The address itself goes back by giving the constant and `app_url` their old value. The old addresses still
belong to the project. This was not tried on the live app.
