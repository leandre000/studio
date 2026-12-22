# Phase 0: what is done and what is left

Checked on 22 December 2026 against the exit criteria in the technical design (TDB, Phase 0). Phase 0 is **not finished**. The features are built, except for what needs the database account, the secrets and an email domain. The ZAP scan also waits for staging.

| #   | Exit criterion                                                                          | State                                                                                                                                                                                         |
| --- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Quality gates in TDB 6.5 are green                                                      | Partly. Lint, types, tests, secret scan, dependency audit, licences and code scan run on every pull request. The ZAP scan starts with staging. Speed on the real site is still to be measured |
| 2   | J1, J2, J14, J22 and J23 pass on staging                                                | Partly. The account parts pass in a real browser on every pull request, but there is no staging site. J23 (AI stays off) is covered by API tests                                              |
| 3   | All AUTH and AIR Must items, and invitation and password emails                         | Partly. Emails are queued, encrypted, and sent through Resend. Until there is a domain they reach only the owner of the Resend account                                                        |
| 4   | Authorisation matrix and row-level security tests exist and pass                        | Done, for the tables and endpoints that exist                                                                                                                                                 |
| 5   | Staging over HTTPS, correct headers, test data only                                     | Ready to run. Deployment, backups and checks are written, and need the secrets in `docs/infra.md`                                                                                             |
| 6   | Migrations go up, down and up again                                                     | Done. Runs on every pull request                                                                                                                                                              |
| 7   | Storybook shows every state of the main controls                                        | Done                                                                                                                                                                                          |
| 8   | Screenshots of sign-in and both portals in both themes pass the look-and-feel checklist | Screenshots made. Waiting for Pascal's review                                                                                                                                                 |

## What is needed to finish

1. **A Neon database and four secrets**, for the staging site. `docs/infra.md` lists them. Sentry can wait.
2. **An email domain**, so invitations and password resets reach everyone, not only the owner of the Resend account.
3. **The full privacy notice**, approved (OI-01, OI-03). The screen shows a short draft.
4. **A try with a real authenticator app.** The tests make codes with the same library the API uses.

## Known gaps

- There is no screen yet for inviting and managing people. The API for it is ready.
- The provisional decisions in `DECISIONS-PENDING.md` still need their owners.
