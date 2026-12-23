# When something is lost

The public part of the plan: what is kept and what to do. Where keys and passwords are, and who has them, is in the private records.

## What we aim for, and what is true today

| Aim                                | Today                                                                                                             | State       |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------- |
| Lose at most 15 minutes of work    | Up to 24 hours: one encrypted backup a night                                                                      | **Not met** |
| Back within 60 minutes             | Not timed yet as a whole                                                                                          | Not proven  |
| Previous app version in 10 minutes | 8 seconds, answer included: test site, 23 December 2026 ([runbook](DEPLOYMENT_RUNBOOK.md#going-back))             | Met         |
| An outage is noticed in 5 minutes  | Asked every minute; two failed answers in a row are an outage, and an e-mail goes to the owner (trial: 2 minutes) | Met         |
| A backup can be restored           | 301 of 301 tables on 21 December 2026                                                                             | Met         |

Losing less than a day needs backups all day long, which the free plan does not have. That is a decision of the owner.

## What is kept

| Part              | Where                                                                      | How long                               |
| ----------------- | -------------------------------------------------------------------------- | -------------------------------------- |
| Database          | Encrypted file every night (AES-256), read back and compared after writing | 14 days, the first of a month one year |
| Structure         | `supabase/migrations`; `npm run db:rebuild` builds it in seconds           | In Git                                 |
| App               | This repository, and the last deployments at Vercel                        | In Git                                 |
| Uploaded files    | Supabase storage only                                                      | **No second copy**                     |
| Keys and settings | Vercel and Supabase; the list of names is private                          | —                                      |

## What to do

**The app does not answer, the database does.** Go back to the previous deployment ([runbook](DEPLOYMENT_RUNBOOK.md#going-back)).
Is it Vercel itself? Look at its status page and wait; nothing is lost.

**The database does not answer.** Look at the status page of Supabase. A free project that nobody used for a week is paused: press
Resume. After a restart, count the newest orders and look at the history before people go on.

**Data was changed or deleted by mistake.**

1. Do not restore the whole database: that would lose everybody's work since the night.
2. The history (`audit`) holds the old and the new value of a changed record. Correct from there.
3. Is that not enough? Restore the backup into a new, empty database, and copy only the missing rows from it.

**The whole database is lost.**

1. Make a new Supabase project. Decrypt the newest backup with the passphrase.
2. Restore it. Compare the number of tables and rows with the list that belongs to the backup.
3. Run `npm run test:tenant` and `npm run test:roles` against a copy, on your own computer.
4. Put the new address and keys in the settings of Vercel and deploy the last good commit.
5. Tell people which hours are missing.

**A key has become known.** Make a new one at its service first, put it in the settings, deploy, then end the old one. Look at the
log for its use.

## Practice

Every quarter: restore the newest backup into an empty database and go back one version on the test site, both with a clock. Write
the minutes in the table above.
