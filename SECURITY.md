# Security policy

## Reporting a weakness

If you find a security weakness in ByKonsol (https://mylogistics.bykonsol.app), please tell the portal owner
privately through the ByKonsol contact page or your ByKonsol account manager. Do not open a public issue
and do not test against other companies' data.

Please include what you found, the page or API involved, and the steps to see it. We aim to:

| Step                              | Target               |
| --------------------------------- | -------------------- |
| Confirm we received the report    | 2 working days       |
| First assessment and severity     | 5 working days       |
| Fix for critical or high severity | 14 days              |
| Fix for medium or low severity    | Next planned release |

## Supported versions

Only the version running at https://mylogistics.bykonsol.app is supported. There are no installed copies.

## How we handle a report

1. Reproduce it on the test site https://bykonsol-test.vercel.app, never on another customer's data.
2. Record the severity, the root cause and the fix in the pull request that fixes it.
3. Back up the database, apply the fix with a rollback script, and re-verify per role.
4. Follow the incident response plan when personal or customer data may have been exposed.

The security controls, the threat model and the standards self-assessment are kept outside this public repository.
