# When something goes wrong

Start with https://rcil-learning-api.vercel.app/healthz, or https://rcil-studio-api.vercel.app/healthz for the test site.

| What you see there                     | Go to                                                     |
| -------------------------------------- | --------------------------------------------------------- |
| Nothing, or an error                   | [The API does not answer](api-not-responding.md)          |
| `"db":"waking"` for more than a minute | [The database cannot be reached](database-unreachable.md) |
| `"status":"ok"` and `"db":"ok"`        | The part that does not work, below                        |

| What does not work                                              | Go to                                                        |
| --------------------------------------------------------------- | ------------------------------------------------------------ |
| Emails                                                          | [Emails do not arrive](email-not-arriving.md)                |
| Files cannot be added or opened                                 | [Files do not work](files-not-working.md)                    |
| Files stay on "Checking"                                        | [Files wait for their check](files-stuck.md)                 |
| Something must leave the internet now                           | [Take a paper offline](take-paper-offline.md)                |
| Somebody may be signed in who should not be                     | [Sign everybody out](sign-everybody-out.md)                  |
| A secret was seen                                               | [Replace a secret](rotate-secrets.md)                        |
| The security check found something, or somebody reported a hole | [A hole in the security](security-finding.md)                |
| Data is gone or wrong                                           | [Restore the database from a backup](restore-from-backup.md) |
| A free plan is nearly full                                      | [Move](move.md)                                              |
| The automatic people were stopped                               | [Automatic people](automatic-people.md)                      |
| A new version broke something                                   | [Go back to the version before](go-back.md)                  |

Every answer of the API has an `x-trace-id`, and error pages show it. Search for it in Vercel's logs to find what happened.
