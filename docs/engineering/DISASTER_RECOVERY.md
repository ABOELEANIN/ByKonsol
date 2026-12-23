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

| Part              | Where                                                                                             | How long                                   |
| ----------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Database          | Encrypted file every night (AES-256), read back and compared after writing                        | 14 days, the first of a month one year     |
| Structure         | `supabase/migrations`; `npm run db:rebuild` builds it in seconds                                  | In Git                                     |
| App               | This repository, and the last deployments at Vercel                                               | In Git                                     |
| Uploaded files    | Supabase storage. A nightly encrypted copy is prepared ([below](#the-copy-of-the-uploaded-files)) | **No second copy until it is switched on** |
| Keys and settings | Vercel and Supabase; the list of names is private                                                 | —                                          |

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

**Uploaded files are lost.** See [below](#the-copy-of-the-uploaded-files): a few files come from a restore into a folder, all of
them go back with `restore-to-supabase`.

**A key has become known.** Make a new one at its service first, put it in the settings, deploy, then end the old one. Look at the
log for its use.

## The copy of the uploaded files

`.github/workflows/files-copy.yml` runs `scripts/files-copy/run.mjs` every night. It encrypts each file on its own (AES-256-GCM),
puts it in a folder of the owner's Google Drive and reads it back. Only new and replaced files are carried. Google sees neither
names nor contents. A deleted file stays in the copy for 30 days. On the first of a month every copy is read back and compared.

**Switch it on** (once): make an OAuth client in a Google Cloud project with the Drive API on, publishing status "In production"
(under "Testing" the permission ends after 7 days), and give it the scope `drive.file`: it then sees only the files that it made.
Put these secrets in the settings of the repository: `FILES_COPY_SUPABASE_URL`, `FILES_COPY_SUPABASE_KEY`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `FILES_COPY_PASSPHRASE` (24 characters or more, also kept outside GitHub: without
it nobody can read the copy). Then start the workflow by hand with "copy" and with "check".

**Bring files back**, with the same six settings in the environment (`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` instead of the
first two names):

1. `node scripts/files-copy/run.mjs check` reads every copy and compares it with its fingerprint. It changes nothing.
2. `node scripts/files-copy/run.mjs restore <new empty folder>` puts all files there, one folder per bucket.
3. `node scripts/files-copy/run.mjs restore-to-supabase` puts them into the Supabase project of the settings. Restore the database
   first, so that the buckets are there. A file that is already there stays as it is, so it can be started
   again when it was cut off.

## Practice

Every quarter: restore the newest backup into an empty database, the uploaded files into an empty folder, and go back one version on
the test site, all with a clock. Write
the minutes in the table above.
