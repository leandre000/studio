# Learning Studio: a guide for administrators

You decide who comes in, what the rules are, and what leaves the studio. Every change you make is written in the audit log, which nobody can edit.

## First

1. Sign in and set up two-step sign-in with an app on your phone. Everybody on the staff has to.
2. Save your recovery codes somewhere safe. Each works once.
3. **Invite a second administrator.** If you lose your phone, only another administrator can help you.

## Fill an empty studio

1. **Courses and rubrics:** write a course and publish it. Students can only join a course that is published.
2. **People, New cohort:** make a class.
3. **Invite** the staff, then the students, into that cohort. You can invite people earlier, without a cohort.
4. **People, Students** beside the cohort: put the whole class on a course at once, also people who were invited earlier. Do the same when the next course begins.

## People

- **People, Invite one person:** give an address, a role and, for a student, a cohort and a course. The invitation works for 48 hours. Send it again from the same page.
- **No email arrived?** Choose **Manage** beside the name, or the whole cohort, and hand over the link, a code to scan or a printed sheet. The same for a new password. Give it only to that person: whoever opens it first gets in.
- **Many at once:** upload a list. If one line is wrong, nobody is invited, and the page says which line.
- **Roles:** a _student_ learns. A _reviewer_ answers students of their cohorts. A _course lead_ also gives out reviews, writes courses and approves papers. An _administrator_ sees everything. A _funder_ sees totals and published work only.
- **Cohorts:** make one, choose its staff and add its students. Staff see only the cohorts they belong to.
- **Somebody leaves:** turn the account off. They are signed out everywhere at once, and their work stays.
- **Somebody lost their phone:** make sure that it is really them, for example by calling them. Then reset their two-step sign-in.

## Every day

- **Find** a student or a page from anywhere with **Ctrl K**, or the magnifying glass on a phone.

- **Overview** shows how students are doing and why somebody needs a conversation. It is a reason to talk to them, not a grade.
- **Queue** holds the work that waits for an answer, the most urgent first.
- **Students** has a switch for **Pulse**, for you and the course leads. It lets a class share good news. Only students who say yes appear.
- **Live** can also hold a training for staff: choose **Staff only** when you plan it. All staff find it in the **Learning Space**, and no student does.
- **Learning Space** has a certificate for each training that somebody finished. Only that person can download it.
- **Settings** holds the time to answer, when students count as quiet or late, file sizes, and the words of the emails. A change works at once. **Storage** there shows how much room is used and by whom. At 80% it warns you.

## What leaves the studio

- **Publications:** only a course lead or an administrator can approve a paper, and only its author can make it public. An administrator can take it down there, at once. When RCIL uses an approved paper in a research brief or a community initiative, record it beside the paper. Its author sees that, and funders see how many papers are used.
- **Reports:** totals without names. A funder sees a report only after you release it, and you can take that back.

## Somebody asks for their data

Open **People**, choose the person, then **Their data**.

- **Download their data** makes one ZIP file with everything about them. Hand it over safely, and delete your copy.
- **Erase** takes their account and work away for good. It cannot be undone. A published paper goes offline, unless its author agreed to keep a copy without a name. You then read that copy first. Do this within 30 days of the request.

After a backup is restored, everybody who was erased since has to be erased again. See `docs/runbooks/erase-after-restore.md`.

## Look after it

| When        | What                                                                                   |
| ----------- | -------------------------------------------------------------------------------------- |
| By itself   | GitHub sends an email when a site does not answer, a backup fails or a limit is near   |
| Every week  | Vercel: how much of the free plan is used (`docs/vendor-limits.md`)                    |
| Every month | Restore one backup into an empty database, with `docs/runbooks/restore-from-backup.md` |
| Every month | Compare what is used with `docs/vendor-limits.md`                                      |
| Every term  | People: turn off accounts of staff who left, and look at who is an administrator       |
| At once     | A key or password was seen by somebody else: `docs/runbooks/rotate-secrets.md`         |

Something does not work? `docs/runbooks/README.md` says where to start.
