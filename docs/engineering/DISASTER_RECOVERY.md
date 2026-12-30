# When something is lost

The public part of the plan: what is kept and what to do. Where keys and passwords are, and who has them, is in the private records.

## What we aim for, and what is true today

| Aim                                | Today                                                                                                                                                                      | State         |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Lose at most 15 minutes of work    | A copy of what changed is made every 10 to 12 minutes and was restored: about 14 minutes at most. Measured over less than an hour on 25 December 2026, not yet over a week | Partly proven |
| Back within 60 minutes             | Restoring the database: 32 seconds, 25 December 2026. Making a new project and entering the keys is not timed                                                              | Partly proven |
| Previous app version in 10 minutes | 8 seconds, answer included: test site, 23 December 2026 ([runbook](DEPLOYMENT_RUNBOOK.md#going-back))                                                                      | Met           |
| An outage is noticed in 5 minutes  | Asked every minute; two failed answers in a row are an outage, and an e-mail goes to the owner (trial: 2 minutes)                                                          | Met           |
| A backup can be restored           | 463 of 463 tables, 328,296 rows, every function and access rule, all 807 links between tables, 25 December 2026                                                            | Met           |

Between two nights the workflow "Changes of the database" of the backup repository copies every table that changed, with its history,
encrypted. GitHub starts planned runs late or drops them, so each run starts the next one after the wait timer of the environment `ten-minutes`; the plan
starts the chain again when it breaks. The times in the names of the files say how much could be lost.
A guarantee needs point-in-time restore, a paid extra of Supabase. That is a decision of the owner.

## What is kept

| Part              | Where                                                                                                 | How long                               |
| ----------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Database          | Encrypted file in Google Drive every night (AES-256), read back and compared after writing            | 14 days, the first of a month one year |
| Changes of a day  | Encrypted copy of every table that changed since the night                                            | Until the next nights                  |
| Structure         | `supabase/migrations`; `npm run db:rebuild` builds it in seconds                                      | In Git                                 |
| App               | This repository, and the last deployments at Vercel                                                   | In Git                                 |
| Uploaded files    | Supabase storage, and once a day encrypted in Google Drive ([below](#the-copy-of-the-uploaded-files)) | 30 days                                |
| Keys and settings | Vercel and Supabase; the list of names is private                                                     | —                                      |

## What to do

**The app does not answer, the database does.** Go back to the previous deployment ([runbook](DEPLOYMENT_RUNBOOK.md#going-back)).
Is it Vercel itself? Look at its status page and wait; nothing is lost.

**The database does not answer.** Look at the status page of Supabase. After a restart, count the newest orders and look at the history before people go on.

**Data was changed or deleted by mistake.**

1. Do not restore the whole database: that would lose everybody's work since the night.
2. The history (`audit`) holds the old and the new value of a changed record. Correct from there.
3. Is that not enough? Restore the backup into a new, empty database, and copy only the missing rows from it.

**The whole database is lost.**

1. Make a new Supabase project. Decrypt the newest backup with the passphrase.
   Restore it, then add the newest copy of the changes with `changes-apply.sh` of the backup repository: it compares every table and line.
2. Compare the number of tables and rows with the list that belongs to the backup.
3. Run `npm run test:tenant` and `npm run test:roles` against a copy, on your own computer.
4. Put the new address and keys in the settings of Vercel and deploy the last good commit.
5. Tell people which hours are missing.

**Uploaded files are lost.** See [below](#the-copy-of-the-uploaded-files): open the copy and take a few files, or put all of
them back with `restore.mjs`.

**A key has become known.** Make a new one at its service first, put it in the settings, deploy, then end the old one. Look at the
log for its use.

## The copy of the uploaded files

The workflow "Database backup" of the backup repository makes it once a day (`files-copy.sh` there). It asks the function `files-copy`
at Supabase what there is, downloads every file and compares it, and stores all of them in one encrypted file in the shared drive
"MyLogistics backups", in a folder `files-<date>_<time>`. Then it reads the stored file back and compares every file again. Copies
are kept for 30 days. After three days without a copy the portal admins get a message in the app.

Nobody holds a key for it: each run makes one, writes its fingerprint in `audit.files_copy` (`key_hash`) and replaces it at the end.

**Bring files back.** Decrypt the file as the README of the backup repository says; that gives a folder with `list.json` and
`current`. The names in `current` are short codes, `list.json` says which file is which. A few files: take them from there. All:
restore the database first, so that the buckets are there, then run `node scripts/files-copy/restore.mjs <folder>` with
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the environment. It compares every file before it sends the first one. A file that is
already there stays as it is, so it can be started again.

## Practice

The newest backup is restored into an empty database on the 2nd of every month, compared with the file and timed (workflow "Restore
drill" of the backup repository; it can be started by hand).

Every quarter: make a new Supabase project and enter its keys in a preview of the app, open a few files of the copy, and go back one version on
the test site, all with a clock. Write
the minutes in the table above.
