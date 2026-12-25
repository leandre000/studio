# The automatic people were stopped

After every new version, five automatic people go through the whole test site in a real browser: an administrator, a reviewer, a course lead, a funder, and a student with a phone. To start them yourself, open **Actions**, **Automatic people on the test site**, **Run workflow**. They need about five minutes.

They do what real people do, in 15 steps:

1. A visitor opens the first page and the policies.
2. The administrator signs in with two steps, writes a course and publishes it, invites the staff, makes a class and invites the student.
3. Everybody opens their link and makes an account. Each is refused what belongs to others.
4. The student writes, adds a photo, a PDF and a table, and sends the table for review. The reviewer asks for a change, gets it, and verifies.
5. A class is held live, with the class screen.
6. A paper is approved, published, downloaded by a visitor and taken back.
7. A report reaches the funder.
8. The administrator downloads the student's data and erases them.

At the end, everything of theirs is deleted, also the course. What stays are empty, erased accounts and lines in the audit log. Their names begin with "Robot", and nobody sends email to `robots.invalid`. They refuse to run on a database for real people, so never on production.

**When they were stopped**, GitHub opens an issue.

1. **Open the run.** The step with a cross says what they were doing, and the lines under it what they did not find.
2. **Do the same by hand** on the test site. If it fails for you too, the new version is broken: do not deploy it to production.
3. **It works for you?** Press **Re-run failed jobs** once. A slow connection can stop them.
4. **It says "Errors in a page, or from the server"?** Look for the error in Vercel's logs of the same minute.

To run them on your own computer, with the studio running there:

```bash
SITE=https://localhost:3443 DATABASE_URL_E2E_ADMIN=postgres://... pnpm --filter @studio/e2e robots
```
