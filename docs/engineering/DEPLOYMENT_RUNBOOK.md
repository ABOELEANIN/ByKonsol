# Going live and going back

Who may, and in which order, is in [deploy-lanes.md](../deploy-lanes.md). This page is the list to follow.

## Before

- [ ] The owner said "go live" for every change in it.
- [ ] All checks of the pull request passed. `sbom` says "skipped" on a pull request; that is normal.
- [ ] A database change ran on the test site first, that run is recorded (`ops.fn_test_record`), and its undo SQL is written.
- [ ] A backup exists when existing data is deleted or rewritten.

## Database change (lane `DB`)

1. Take the lane, then apply the migration with `set local lock_timeout = '3s';`.
2. Look at the result, then `select audit.fn_schema_fingerprint_take();`.
3. Name the file after the version that the live database gave it. Merge the pull request the same day.
4. Release the lane.

A database change goes live **before** the app that needs it, and has to work with the app that is live now. So the app can go
back without the database.

## App (lane `PROD`)

1. Merge the pull request. Take the lane.
2. Deploy the newest `main` with target `production`. This takes 3 to 5 minutes, and the old version answers until the new one is ready.
3. Check: the deployment is `READY` and has the live address, `/api/site-icon` answers 200, `/api/search` answers 401 to a visitor,
   and there are no new errors in the runtime log after five minutes.
4. Write the change note and release the lane with the deployment id and the commit.

## Going back

**When:** sign-in fails, a main screen does not open, data of another organization shows, or new errors keep coming.
Go back first, look for the cause afterwards.

1. Take the lane `PROD`. In an emergency, do not wait for it: tell the thread that holds it.
2. In Vercel, open the previous deployment and choose **Promote to Production** (or **Instant Rollback**). Nothing is built, so it
   is a matter of seconds (8 on 23 December 2026, on the test site). The id is in the last `PROD` line of `ops.v_deploy_lane` before yours.
3. Check as after going live.
4. A database change stays, unless it is the cause. Then run its undo SQL. **Never undo a database change that already holds new
   data without looking at that data first.**
5. Stop the merge train: say in the lane what is broken, and do not deploy `main` until the correction is on it.

## A release with a number

`Release` in GitHub Actions, with the next version number: it writes the notes from the commit messages, the list of parts (SBOM)
and the checksums. Version 0.2.0 of 23 December 2026 was the first.
