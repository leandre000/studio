# Brief for the penetration test

For whoever offers or does the independent test before the pilot (NFR-SEC-007, C9). _Provisional: Leandre decides about the cost and the company._

## What it is

A website where students write research and add files from the field, and staff review it. A few hundred people at most. It will hold names, email addresses, work, and photos that can show other people.

- Website: Next.js 16. It passes `/api/v1` on to the API.
- API: NestJS 12 on Node 24. 175 endpoints, described in `/api/v1/openapi.json` outside production.
- Database: PostgreSQL 18. Row-level security decides who can read what.
- Files: private storage that speaks S3. Links are signed and work for 5 minutes.
- Five roles: student, reviewer, course lead, administrator, funder.

## What to test

1. **Reading or changing somebody else's work.** Between students, between cohorts, and from each role to the next. This matters most.
2. Signing in: two-step sign-in, recovery codes, invitations, password reset, locks, sessions.
3. Files: hiding one kind in another, very large ones, the check for malware, and links after they should have ended.
4. Text by students that staff open, comments, course texts, reports, and the PDF of a paper.
5. Links without an account: published papers, portfolios, class screens.
6. The live class: seeing an answer that was not shared, or a name that was not agreed to.
7. Export and erasure of a person.
8. The limits on requests, also with many addresses, and with 60 people behind one.

Not part of it: overloading the service, tricking people, and the vendors' own systems.

## Where

On a copy of production with made-up people, not on production. **The host has to agree first.** Vercel allows no penetration test without its written permission. The tester gets the source code, two accounts for each role in two cohorts, and one person to call.

## What we need back

A report with each finding, how bad it is (CVSS 4.0), and how to repeat it. Then **one retest** after the repairs, and a short letter that can be shown to others. Whatever data was seen is deleted.

Critical and high findings are repaired before the pilot. For all others, a person decides and it is written down.

## What we know already

The [self-assessment](self-assessment.md) lists the gaps. It also says what was tried already. ZAP 2.17 scanned the site as each of the five roles on 25 December 2026 and found nothing serious.
