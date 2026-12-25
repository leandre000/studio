# Decisions and assumptions

## OI-07: No AI provider chosen (22 December 2026)

**Status:** recorded. Owner: CTO.

**Decision.** RCIL Learning Studio v1.x has no AI feature and no AI provider has been chosen. Nothing in the documents commits RCIL to a provider, a model, or a cost.

**What exists.** One internal interface, `AiGateway`, with a disabled adapter that returns `AI_DISABLED`. All flags are off, no AI host can be reached, and no AI account exists (FR-AIR-001 to 007, TDB 5.11, journey J23).

**What must be decided before any AI feature is proposed**

1. Which provider, and where it processes and stores data.
2. Whether student work may be sent to it, with what consent, and whether counsel agrees (OI-01).
3. Who pays, and the monthly limit.
4. Which tasks it may do. It may never verify, approve, publish, or message students (FR-AIR-004).

**How to change this.** Raise a change request (TDB Appendix D) and write an ADR.

## Build choices, Phase 0 (22 December 2026)

Each of these can be changed. They differ from the documents or fill a gap in them.

**Node 24 and Next.js 16, not Node 22 and Next.js 15.** Security releases for Next.js 15 end on 31 January 2027, before the pilot. Node 22 follows on 30 April 2027.

**TypeScript 6, not 7.** The lint rules we rely on (typescript-eslint 8) do not support TypeScript 7 yet. Move up when they do.

**Semgrep in place of CodeQL.** CodeQL on a private repository needs a paid GitHub plan. Semgrep runs in the same place and costs nothing.

**No branch protection yet.** GitHub Free does not offer it on private repositories. Until the plan changes, nobody pushes to `main` directly, and nothing merges unless CI is green. If the repository moves to a paid plan, require a pull request, the two CI jobs and signed commits, and block force pushes.

**A small storage server of our own for the tests, not MinIO.** The documents name MinIO, but its public Docker image has been withdrawn. The tests start a server that keeps files in memory and checks signed links the way the real storage does. Each deployment tries the real storage as well.

**The API cannot read password hashes, authenticator secrets or token hashes.** The database refuses, even for administrators. The sign-in steps will use a few narrow database functions instead.

**A `system` role for background jobs.** Row-level security needs to know who is asking, and a job has no person behind it. Jobs identify themselves as `system`, which only reaches the tables a job needs. No person can be given this role.

**Emails wait in the outbox encrypted.** Invitation and reset emails contain working links. The documents require those links to be stored only as hashes, so the queued copy is encrypted, then cleared once sent.

**Course leads cannot edit courses yet.** The permission table says a course lead edits their "own course", but no table records which course that is. Only administrators can write course content until the course builder is designed in Phase 3.

**Tables brought forward.** `consents` and `user_prefs` move from Phase 1 to Phase 0, because the privacy notice and the settings screen need them.

**Buttons need a reason to be off.** `disabledReason` replaces the usual `disabled`, so the reason is always written beside the control. Controls that are off can still be reached by keyboard and screen readers.

**Tailwind arrives with the web app.** The controls use plain CSS built on the colour and type names, so they look the same wherever they are used. Tailwind will read those same names for page layout.

**Tables draw every row for now.** The documents ask for a table that draws only the rows on screen. The first tables are short lists of people, so that comes with the first long list.

**The AI gateway has gates but no counters.** The main switch, the list of roles per capability and the person's own choice are checked, and each request would be written to the audit log. Three things come with the first approved provider, because nothing can be counted or checked before then: rate limits and the cost cap, the consent flag on each piece of evidence, and removing names from text.

**The API may call only listed hosts.** `apps/api/src/egress.ts` holds the list. It has one entry, the leaked password check. A lint rule and a test keep to it. Whether the hosting platform can also block other hosts is checked when the staging site is set up (step 6).

**Funders get the short session.** The documents give session lengths for staff (30 minutes unused, 12 hours at most) and students (7 days, 30 days). Funders are not mentioned, so they get the staff lengths, and so does a student who also has a staff role.

**A lock lasts at most 16 hours.** The documents say each lock doubles, with no end. Without one, somebody could shut a person out for months by typing wrong passwords.

**A locked account gets the same answer as a wrong password.** Saying "locked" would reveal that the account exists. The person is told by email.

**If the leaked password check is down, the password is accepted.** Otherwise nobody could accept an invitation while that service is unavailable. The failure is logged.

**Choosing a password signs the person in.** The approved screens say "Set password and continue". A reset still ends every other session first.

**Wrong two-step codes count towards the same lock as wrong passwords.** Someone who has the password would otherwise have endless tries at the code.

**An administrator can reset someone's two-step sign-in.** The documents do not say what happens when a person loses their phone and their recovery codes. A reset signs them out, tells them by email, and makes staff set it up again. Nobody can reset their own.

**Administrators cannot change their own role or turn themselves off.** Another administrator has to. This is what guarantees that one always remains.

**The first administrator is made from the command line.** `pnpm first-admin` prints a link once, and refuses when there is already an administrator.

**Changing an email address needs the password, and tells the old address.** The documents ask only for the new address to be verified. If the new address already has an account, the person is not told, but an administrator is.

**The privacy notice is marked as a draft.** The screen shows the four promises from the approved design. The approved screen also links to a full notice, which nobody has written yet, so that link is left out. Each acceptance records which version was shown. When the final text is approved (OI-01, OI-03), `PRIVACY_NOTICE_VERSION` changes and everyone is asked again.

**Setting up two-step sign-in is a new screen.** The approved designs show entering a code, but not the first set-up or the recovery codes. Both follow the same look. The square to scan is drawn in the browser, so the secret in it is not sent anywhere.

**The six code boxes are one text box.** They look like the approved screen. Pasting, filling in from the phone and screen readers all work better with a single box.

**The leaked password line does not show a tick while typing.** The approved screen shows "Not found in known leaks" already ticked. The check runs when the form is sent, so the line says that instead.

**Form and data libraries wait for the first screen that needs them.** The documents name React Hook Form and TanStack Query. The account screens have one or two fields each, and the API already checks them and says what is wrong.

**Portal pages that are not built yet say what will be there.** The approved first-day screens have buttons such as "Write my first page" and "Create a cohort". Those buttons arrive with the features behind them, so nobody presses one that does nothing.

**People see only the menu items their role allows.** Someone who opens a page of another portal is taken to their own. A person with several roles lands in the staff portal. The API checks every request again, whatever the menu shows.

**The settings screen shows only what works.** Calm mode and the weekly goal arrive with the writing ring in Phase 1, and notification choices with notifications. The approved screen shows a town beside each device. That would need a location service, so the screen shows when the device was last used instead.

**The theme is also remembered in the browser.** The account keeps the choice. The copy in the browser only stops a flash of the wrong theme while the page loads.

**Speed and size are checked with Lighthouse inside the browser tests.** The student home needs someone signed in, which Lighthouse CI on its own does not do. Lighthouse cannot measure INP, because it does not tap anything. A second test taps and types on a slowed-down page and measures it. The tests use HTTPS with HTTP/2, as the host does. Over HTTP/1.1 the same page took 2.8 s to show its main content, over the 2.5 s budget, against 2.0 s over HTTP/2.

**The numbers of JetBrains Mono are a file of their own.** Home shows only numbers in that font, as in “250 of 1,000”, and the whole font took 40 KB of a student's data. `apps/web/public/digits.woff2` holds the ten digits, space, `, . / %` and the letters of “of” (3 KB). It was cut from the font of `@fontsource-variable/jetbrains-mono` with `pyftsubset <file> --unicodes=U+20,U+25,U+2C,U+2E-39,U+66,U+6F --flavor=woff2 --layout-features= --name-IDs=0,1,2,13,14`. Its licence (SIL OFL 1.1) allows this, and the file names it. The landscape on Home is drawn after the words, for the same reason.

**Emails through Brevo are plain text.** Brevo sends every link in a designed email through an address of its own, also the ones that open an account, and only its largest plan can turn that off. The first invitation on production did not open because of it. In plain text, the link is ours, and Brevo does not see who opened it. Resend still sends the designed version.

**The letters of a paper's PDF are part of the program.** Vercel copies only the files that it sees a program use, and left the font files out, so no paper became a PDF on the test site. `apps/api/src/publishing/font-files.ts` holds the letters of Source Serif 4 as text, made by `apps/api/scripts/font-files.ts`, and a test compares it with the font package. Licence: SIL OFL 1.1.

**The studio has a smaller file of the Inter font.** Every page needs it before its words have their final look, and the whole one is 73 KB. `packages/ui/src/styles/inter-latin-studio.woff2` (35 KB) has the letters of English, French and Kinyarwanda and the weights 400 to 800, which are all the studio uses. A text with other letters loads the whole font as well. It was cut from `inter-latin-opsz-normal.woff2` of `@fontsource-variable/inter` with `fonttools varLib.instancer <file> wght=400:800 -o small.ttf`, then `pyftsubset small.ttf --unicodes=U+20-7E,U+A0-FF,U+2013,U+2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+20AC,U+2212 --flavor=woff2 --layout-features=kern,ccmp,tnum --name-IDs=0,1,2,13,14`. Its licence is the SIL OFL 1.1 too, and stands beside it. The speed check found this on GitHub's computers: one with Inter installed never loads the file.

**The test site's API runs on Vercel, not Render.** Leandre chose this on 22 December 2026. The documents name Render, whose free servers sleep. Live sessions were planned with connections that stay open; they work without them (see below). `docs/infra.md` describes the set-up.

**Limits per address are counted in each copy of the API.** Vercel may run several at once, so the real limit can be higher than the number in the code. Account locks are counted in the database and always hold.

**Emails are sent after the answer, by whichever request put them in the queue.** There is no worker that runs all the time. An email that failed is tried again the next time somebody uses the site, once its waiting time is over.

**Emails come from Resend's test address until there is a domain.** It delivers only to the owner of the Resend account. The first administrator is therefore invited at that address.

**Backups are kept in the test site's private storage at Neon, encrypted.** The documents name Cloudflare R2, which needs another account. Those of the test site were files at GitHub until 25 December 2026. The repository became public the day before, so everybody with a GitHub account could have downloaded them, and tried passwords on them for as long as they liked. Each backup is restored into an empty database before the run counts as successful. Real data needs a second storage provider (C14).

**The test database is allowed to sleep.** Keeping it awake would use up the free hours.

**Developers have made-up courses.** `db/seeds/demo.sql` fills three courses so the pages can be tried. The other three say they are still being written. The real modules, outcomes, deadlines and milestones have to come from the course leads. The demo never goes to the test site or into production (TDB 4.6).

**Someone stays on the version of a course they joined.** Everyone else sees the newest published version. Drafts are never shown.

**Every course can be opened, also before joining it.** The approved journey shows a lock and "Opens later". The course page says the same, and shows what is in the course.

**The journey is a list on small screens.** The approved drawing is made for wide screens and would have to scroll sideways on a phone.

**Course pages do not show progress yet.** The approved screen shows which outcomes are verified. That needs the Evidence Board, which comes later in Phase 1, so nothing is shown rather than a wrong zero.

**A small hook loads pages instead of TanStack Query.** Two pages that each read one address do not need it. The workbook, which saves and works offline, is where to look at it again.

**Each section of a workbook has its own revision number.** The documents put one on the whole workbook. Then writing in one section on a laptop and in another on a phone would look like a conflict, although nothing clashes.

**The sections of a workbook are kept with the module.** The documents say the course defines them, but not where. A module starts with Introduction, Methodology and Findings, and the course builder will be able to change them. A workbook keeps the sections it was made with.

**Old versions are thinned out when a new one is kept.** The documents describe a separate job, which free hosting does not run reliably. The last version of each day in Rwanda stays, and submitted versions always stay. The database itself refuses to delete anything newer than 30 days.

**Only the student sees earlier versions.** Staff see the workbook as it is now.

**Writing time is added up as signs of typing come in.** There is no `writing_events` table yet. It can come with the weekly writing ring, if that needs more detail.

**Pictures in a workbook wait for the Evidence Board.** Until then the server takes them out, together with everything else the editor cannot make.

**The writing page may load 400 KB of scripts, not 250.** The 250 KB limit in the documents names the student dashboard, and stays as it is there. The checklist for finishing also asks for "bundle budgets" on the workbook, without a number. The editor alone is about 165 KB. It loads after the rest of the page, and the page meets the same 2.5 second limit.

**Saved text is never put into the page as HTML.** The editor reads the Markdown itself, for writing, for earlier versions and for comparing two texts.

**Opening the workbook without a connection waits for the installable app.** A page that is already open keeps working and saves on the device. Loading it fresh needs the offline shell, which is a later step in Phase 1.

**Unsent text stays on the device after signing out.** Deleting it could lose writing that never got online. The studio only shows it to the student whose section it is. Someone who knows how to look inside the browser of a shared computer could still find it, so this is a choice to confirm.

**Submit, the evidence panel and feedback are not on the writing page yet.** They come with the parts they belong to.

**PostgreSQL 18 instead of 16.** The Neon project chosen for the test site runs 18, and Neon cannot change the version of a project. Local work and the checks on GitHub use 18 too, so that they test what is really used.

**`hast-util-sanitize` cleans what students write, not `sanitize-html`.** Vercel does not let an older-style package load a newer-style one, which `sanitize-html` does, so the API could not start there. Its older versions have known security holes. The list of what is allowed is the same, and so are the tests with attacks. The browser tests now run the API under the same restriction as Vercel.

**Files on the test site are kept with Neon, not Cloudflare R2. Provisional.** Neon offers storage with the same S3 protocol, in Frankfurt, 5 GB for free, in the project that already holds the database. R2 would need one more account. The code works with either, so changing it means changing settings and copying the files.

**The test site does not scan files for malware yet.** The documents ask for our own ClamAV, which needs about 2 GB of memory and a server that is always on. Free plans do not offer that. Every other check runs, and without `TEST_DATA_ONLY` or `SAFE_FILES_ONLY` the API takes no files unless a scanner answers. CI tests against a real ClamAV.

**Two packages under the LGPL. To confirm.** `sharp` (through libvips) makes the small pictures and removes hidden data from photos. `libheif-js` opens photos from iPhones. The documents allow only permissive licences. The LGPL allows using a library unchanged on a server without publishing our own code, and neither is changed nor sent to browsers. This is our reading, not legal advice.

**Evidence can be changed and removed by its student.** The documents list no address for either. A student can correct the title, note, day and outcomes, and remove evidence that is neither verified nor being reviewed. The database holds to that too.

**A newer file waits beside the verified one.** It becomes the evidence once it has passed its own review, so a verified outcome does not lose its proof in between.

**The kind, size and fingerprint of a file belong to a version, not to the evidence.** The documents put them on the evidence itself, but a replacement can be a different kind of file.

**"Submit for review" comes with the review queue in Phase 2.** Until then evidence stays a draft, because nobody could answer it.

**What the home page suggests follows fixed rules.** First a change a reviewer asked for, then a file that was refused, then writing that is due within a week, then the text last worked on, then an outcome without evidence. There is no AI in it.

**A writing session is ten minutes, a term is four months. Provisional.** The documents count weeks with a "meaningful" session and allow one rest week per term, and define neither. A session needs ten minutes of writing, and a break of thirty minutes starts a new one. Terms start in January, May and September. The course leads should confirm both.

**The weekly goal starts at 1,000 words. Provisional.** The student can choose anything from 100 to 20,000. The goal is kept with the person's settings, not with each week, because nothing looks at old goals.

**Taking text out takes it off the weekly ring.** The ring shows what is there at the end of the week, so pasting and deleting does not fill it.

**A celebration shows on the home page, once for everything new.** The biggest thing is the title and the rest is a short list, so a student who was away does not click through ten screens. In Calm mode it waits, and shows if Calm mode is turned off again.

**One achievement cannot be earned yet.** Revision Champion is shown as a goal, with how to earn it, but nothing counts for it so far.

**Achievements are noticed when the home page is opened.** Once earned they stay, even if the text or the photos are removed later.

**In Calm mode the course's word count and progress stay.** Only the weekly ring, the weeks in a row, the stars, achievements, celebrations and the ring on the writing page go away.

**The Studio Guide knows five things to say.** A change a reviewer asked for, a file that was refused, a deadline within three days, a weekly goal that is at most 250 words away, and an outcome without evidence. It says at most two of them by itself while a tab is open, and never the same one twice. On a phone it only speaks on Home, and in the workbook and in Calm mode not at all.

**"Tomorrow is fine" is kept on the device.** It lasts until midnight there, and Home then shows no next step unless the student asks.

**Without a connection the studio opens at a page of its own.** It lists the workbooks that were opened on this device, and they can be written in as usual. Other pages need a connection. The device is ready once a workbook has been opened online.

**A copy of the student's own workbooks stays on the device until they sign out.** Otherwise there would be nothing to open offline. The copy is in the browser's own storage, next to the drafts, and nothing of other people is in it. On a shared computer, students have to sign out.

**Citations follow the author and year style.** The documents ask for references without naming a style. This one is close to APA, such as "(Uwase & Habimana, 2024)". The course leads can still choose another. **Provisional.**

**Sources belong to the student, not to a workbook.** What was cited in one course can be cited in the next. Correcting a source corrects its citations, in each section when it is next opened.

**Evidence stands in the text as a mark, not as a copy.** The text keeps the ID and the title. The photo itself comes from the Evidence Board, so replacing or removing it there shows in the text. Its caption does not count as words.

**The evidence list opens from the toolbar.** The approved screen has it beside the text, where things can be dragged from it. That can be added next to the comments in Phase 2, which use the same place.

**A comment keeps the words it is about, not a position.** The student goes on writing, so a position would soon point at something else. The page looks for the words again, and if they are there twice, takes the ones with the same text before them. Once the words are gone, the comment stays, with the words it was about.

**Administrators read workbooks and do not comment.** That is what the access table in the documents says (TDB 5.3). An administrator who should comment gets the role of reviewer or course lead in the cohort.

**The student says that a comment is dealt with, and staff settle it.** The three states in the documents (open, addressed, resolved) do not say who sets them.

**Several comments beside one section are one notification and one email, until it is read.** A reviewer who goes through a text writes many of them.

**A single section cannot be given to a reviewer from outside the cohort yet.** FR-WBK-009 asks for it as well. It comes with the page where staff are assigned.

**Any reviewer, course lead or administrator can add teaching files, to any module.** The documents do not limit it to their own cohorts, and a course often needs its files before a cohort has started. The person who added a file can take it away, and so can an administrator, which is written to the audit log.

**A teaching file belongs to a module for now.** A live session lists the files it uses. Staff lessons come together with their part.

**PDF files open in the studio, everything else is saved.** That is what the documents ask for while there is no conversion. The PDF reader (pdf.js, Apache-2.0) is served from our own site and loads only when somebody opens a file. Where storage allows it, it fetches just the pages that are looked at.

**A review shows the newest file.** When a student replaces a file that is waiting, the review moves to the new version once it has passed its check, and the student does not lose their place. A reviewer who still has the older one open is told so, and nothing is decided.

**Several pieces of work can get the same decision and note, at most 50 at once** (FR-REV-004). Each one is decided on its own, with the same checks as a single one. What cannot be decided, for example because the student sent a newer file, is named, and the others are done.

**The first answer stops the clock, and only a decision takes work out of the queue.** Feedback without a decision counts as an answer (FR-REV-006). The time left is counted against 24 hours, and turns orange after 80% of it. Both numbers are provisional.

**Work that comes back goes to the reviewer who had it.** The course lead can still give it to somebody else. A course lead gives out reviews in their own cohorts, and an administrator in all of them. The reviewer can be from another cohort, and then sees that one piece of work and the student's name.

**The single-letter shortcuts in the queue can be turned off.** WCAG 2.1.4 asks for this, because speech input can press letters by accident. The choice stays on the device.

**The queue has no rubric checklist yet.** The approved screen shows one. It comes with the course builder, which is where rubrics are written.

**The studio asks for what is new, instead of being told.** TDB 2.5 plans one open connection for each person. On Vercel each of those would keep a paid process running, so the studio asks on every page and every two minutes while somebody looks at it. Live sessions ask in the same way, only more often.

**A notification does not keep the title of the evidence.** It is read together with the evidence, so somebody who loses access to the work no longer sees anything about it.

**Emails can be turned off, notifications in the studio cannot (FR-NTF-002).** Emails about the account itself, such as a new password, are always sent.

**No program watches the clock all day.** The API looks at the reviews at most every 15 minutes, when anybody uses the studio, and when Vercel calls it every hour from 07:00 to 20:00 in Rwanda (`apps/api/vercel.json`). It does not run at night, because each look keeps the free database awake for some minutes, and nobody would read a warning then.

**A review that is due is first the business of whoever has it.** When nobody has it, the course leads of the cohort are told, then its reviewers, then the administrators. Each piece of evidence is announced once. Several at the same time are one email.

**The daily summary is off until somebody turns it on (FR-NTF-003).** It comes in the morning, and only when something waits.

**Made-up people are only for developers.** `db/seeds/demo-people.sql` adds the 21 students and four reviewers of TDB 6.6 to a computer of a developer, with evidence that waits, is verified or needs a change. Nobody can sign in as them, and their addresses end in `.invalid`, to which no email is sent. Their evidence has previews but no files, so downloading it fails. Their text, and the three students for the health classes, come with the Cohort Health Monitor. Until 25 December they were on the test site too. Leandre asked for a clean one, so every deployment takes them away there (`no-demo.sql`).

**An invited student gets their courses at once.** The approved screen asks for a role and a cohort. A course is needed too, because a student joins a cohort by following a course in it. Courses that come first are shown to the student and are not enforced.

**A student who moves to another cohort takes their work along.** They keep the edition of each course they started with. A course that was joined cannot be taken away, because their work belongs to it.

**A list of people is invited as a whole or not at all.** One wrong line stops all of it, so nobody has to find out who was invited already. Administrators cannot be in the list.

**Only administrators choose the staff of a cohort.** The documents let a course lead see the staff of their own cohorts. That comes with the cohort pages.

**Milestones are worked out, not stored.** The documents keep a row for each milestone and enrollment. Here a milestone follows from the verified evidence each time it is shown, so it can never say something else than the evidence does. A student keeps the edition of a course they started with, so its outcomes do not change under them.

**How a student is doing is worked out when somebody looks.** The documents have a nightly job for it. This way staff see it change the moment a student writes, and there is no job that can fail unnoticed. The rules are those of the documents and are **provisional** (OI-02).

**Being behind schedule means a module past its deadline with work still to send.** The documents speak of a milestone schedule, but only modules have deadlines. Work that waits for staff does not count against the student.

**Reviewers see the averages of the cohort, and of the reviewers only themselves.** Course leads and administrators see everyone.

**A round of changes is closed when staff decide about the work that came back.** The documents ask for "feedback loops closed" without saying when that is.

**Feedback on the student's page goes through the evidence or the workbook.** The approved screen has a box for a general note. A note is always about something here, so that the student knows what to change.

**One section of a workbook goes to one more reviewer at a time.** The documents want sections assigned for review, but describe no queue for them. The reviewer gets a message, finds the section under Students, and reads and comments on it until the course lead takes it back. They see no other section.

**Classmates get three questions.** The documents ask for structured feedback without saying which structure: what works, what they would change, and a question if they have one. **Provisional**, awaiting the course leads. A draft closes to classmates as soon as it is sent for review.

**A live session asks again and again, instead of keeping connections open.** The documents plan an open stream for each person and the last words in the memory of one server. On Vercel, one part of the API does not see the memory of another. So the class screen asks about every second and a student's page every three seconds (six when the connection is weak), and a phone sends what somebody writes at most once a second. A test checks that new words are on the class screen within two seconds. Each lesson therefore costs many requests on the free plan, so a real class needs a look at the usage first.

**What the class screen shows is kept as little as possible.** Only the last words of whoever is shown are stored, in a table that PostgreSQL does not log and backups leave out. They are deleted when the student stops, when the host shows something else, and at the end. No copy of an answer is kept with the session: the workbook has it. The documents allow one if both agree, which can come later.

**A code for the class screen is typed once.** The computer then holds a long secret, only in that tab, that shows this one class screen. The code runs out after ten minutes, and both stop at the end of the session or when the host turns the screens off.

**An answer to an exercise is a section of the student's own workbook.** The page says that the class sees nothing until the student shares, and not "Nothing leaves your phone" as on the approved screen, because the writing is saved online as always. How far somebody is comes from the words saved in that section and from the button "I am done".

**The class screen says "Participant 7".** The first name comes with it only if the student ticked that. **Provisional**, awaiting the product owner, as in FR-LIV-004.

**Not tried in a real classroom yet.** Before the first real session, test the connection of the place where it is held (OI-09). Sessions for staff only come with the Learning Space.

**The load tests are in `e2e/load`, and run on one computer.** `pnpm --filter @studio/e2e load classroom.js` needs k6. On 23 December 2026, on the computer it was built on: with 60 students writing and one on the class screen, new words were there after 0.74 seconds for 95 of 100 looks. With 2,000 reviews waiting and 15 reviewers, the queue answered 95 of 100 times within 0.25 seconds. That says that the program is fast enough, not that the free plans of Vercel and Neon are. The same tests have to run on production's own configuration before the pilot. All results are in `docs/performance.md`.

**A course lead changes the courses that students of their cohorts take.** The documents say "own" courses without saying what makes a course somebody's own. Administrators change every course. **Provisional**, awaiting the course leads.

**A published version never changes, not even its deadlines.** The database refuses it. A change starts the next version, as a copy, and there is one draft for each course at a time. A teaching file belongs to a module of one version, so publishing takes the files along to the new one, and taking a file away in one leaves the other.

**The names of the six courses are fixed.** The documents list them (FR-CRS-001), so the builder changes what is in them.

**The rubric in the review queue is there to look at.** Reviewers can tick what they checked, but the ticks are not saved, because the documents ask for one decision and not for points.

**Staff are warned after a share of the time, not when some hours are left.** The approved settings screen has "Warn reviewers when this much time is left: 6 hours". FR-REV-007 speaks of 80% of the time, so the page asks for that.

**Five emails can be reworded.** Those the approved screen names: invitation, new password, feedback, a change, and verified. The greeting, the button and its link stay, so that nobody can send people somewhere else. Emails about somebody's account and about reviews keep their words.

**A setting that is missing or makes no sense counts as its usual value.** So a mistake in the database cannot stop the queue.

**Erasing takes the work away and leaves a row without a name.** _Provisional: awaiting CTO with legal counsel._ Workbooks, evidence, files, reviews of that evidence and everything about the account are deleted. Feedback that somebody gave to others stays with "Former RCIL trainee" or "Former RCIL staff" as its author, because it belongs to the work of the other person. Agreements stay with an ID and a date, as proof. So numbers in analytics go down when a student is erased. A person's own request goes through an administrator, and nobody can erase themselves.

**An export is put together in the administrator's browser.** The API answers with the data and with links to the files that work for an hour. The host limits an answer to 4.5 MB, and evidence can be much larger. Earlier versions of a workbook are in it when they were kept on purpose; the automatic ones, which are deleted after 30 days, are not.

**Lessons for staff are written as one document.** A track with its lessons and questions is saved and published as a whole, in versions, as courses are. Lessons keep their ID from version to version, so a lesson that somebody finished stays finished when its words change.

**The starter tracks belong to nobody.** They are examples on the test site (OI-08), and only administrators change them. Everybody else who writes lessons changes their own.

**Looking at who finished the mandatory lessons is written in the audit log.** The list says nothing about optional lessons or answers. To students and funders, nothing of the Learning Space exists: the answer is "not found", and not "you may not".

**The practice queue lives in the browser.** The documents plan a cohort of made-up students in the database. The practice queue is the real queue with four made-up pieces of work instead, and it never asks or tells the API anything. So nothing of it can reach a real queue, analytics or an export (FR-SLS-006). It is gone when the page closes. After each decision it says what we would have done, and why.

**An answer is judged when somebody presses "Check my answer".** On the approved screen it happens on choosing one. With a keyboard, that would send every answer on the way to the one that is meant.

**A certificate for staff is made when they ask for it, and nothing is kept.** It says which lessons somebody finished and when, and no answers. Nobody else can get it or hears about it (FR-SLS-008). It says that it is not an accredited qualification, because nobody has decided that it is.

**A live session for staff has no class.** Any member of staff can plan one, and all staff can join (FR-SLS-009). Its files come from the published lessons for staff. Staff have no workbook, so they work on an exercise on paper or together and press "I am done". There is no writing to share, so nobody can be shown on the class screen. The host sees who is there, and the page says so before they press.

**Every screen needs a code of its own.** A session can have several (FR-LIV-011), and they all show the same. Different contents on different screens are not built.

**Sounds and vibration are two switches in the settings.** Both are off (FR-ENG-008). The sounds are made in the browser, so there are no files. iPhones and iPads cannot vibrate from a website, and the switch says so there.

**A paper is a copy of the work on the day it was sent in.** Changes in the workbook after that do not reach it, so what staff approved is what people read. It is kept in the database as cleaned text, and not as an HTML file in the file storage as in TDB 4.2, so that one rule decides who can read it.

**A paper that needs a change comes back.** The documents name the statuses but no way back. Staff write what has to change, and the student puts the paper together again. The new one takes the place of the old one.

**The link of a paper or a portfolio can be copied again.** _Provisional, C4._ TDB 5.3 keeps only a hash, so a link could be seen once. Students lose links, and a new one breaks those already sent. So the link is also kept encrypted, with the same key as the codes for two-step sign-in, and only its owner gets it.

**"Only me" stops the sharing, and the approval stays.** Choosing it for a published paper breaks its link at once. Publishing again makes a new link.

**The funders of RCIL can read papers for "everyone who sees my portfolio".** The approved screen does not say so to the student, so ours does, before they choose.

**The PDF is made with pdfkit.** The documents name React PDF, which cannot make a tagged PDF, and a screen reader needs the tags (NFR-ACC-001).

**A copy without a name waits for an administrator.** _Provisional, C5._ When the author is erased, the paper leaves the internet at once. The name goes, and so do the pictures, but the text can still say who wrote it. So somebody reads it before it is public again.

**Reports are made at once.** _Provisional, C12._ They hold a handful of totals, so the table of waiting exports in TDB 4.2 is not needed. An administrator decides which funder sees which report, and can take it back.

**Course leads write down when RCIL uses a paper.** They name the research brief or the community initiative (FR-ANL-007). Only an approved paper can have such a record. Its author sees it. Funders see the number of papers used, once there is one, in place of "findings used in RCIL field projects" on the approved screen. If the paper goes, so does the record.

**On a phone, Feedback and Portfolio are under "You".** The round bar at the bottom has room for five.

**The browser tests run once for the same files.** A change is tested in its pull request. When exactly those files are merged, the browser tests are not repeated, because GitHub's free minutes are few. Everything else runs again. If something else was merged in between, all of it runs.

**ZAP and the load tests are started by hand.** The documents want ZAP on every merge. It takes about 10 minutes of GitHub's free ones each time, and Vercel does not allow scans of the site. So `pnpm --filter @studio/e2e scan` runs it against a local copy. Do it before every release.

**There is one image for the API and one for the website, from one file.** `docker/Dockerfile`. NFR-MNT-003 says "a single containerised build". They start apart, so that each can have the size it needs.

**Nothing is deleted after a period yet.** _Awaiting OI-03._ The periods in SRS 6.2 are not approved, and the shortest is counted in years. The job that deletes has to be there before the pilot ends.

**Made-up courses come only with `TEST_DATA_ONLY`.** The script that prepares a database adds them only then, so production starts empty.

**The self-assessments of security and accessibility were written by who wrote the code.** They say so. Both need a person from outside.

**Pulse names the outcome, and not the evidence.** The approved screen shows a photo, the title of the evidence and what the reviewer wrote. The title and the note can name people or places, so the class sees the first name, the course and the outcome. It shows what was verified after the student said yes, for 30 days.

**Whoever wants to see Pulse shares as well.** There is one switch for both. The course lead opens it for the cohort first, on the page Students. How many cheered is shown only to the one they cheered on, so that nobody compares (no leaderboards, FR-ENG-005).

**"Revision Champion" counts requests for a change whose newer version was verified.** Five of them earn it.

## The pilot, on free plans (25 December 2026)

Leandre decided these for the first month, on 23 and 24 December 2026. They end with the pilot, or when a paid plan starts.

**The API stays on Vercel for now, not Render.** Leandre asked for Render, or the best other free option if Render is too weak. Measured with exactly Render's free size, a class of 30 works, but 30 people who sign in at the same moment wait up to 18 seconds, and the server needs 21 seconds to start after each sleep ([performance.md](performance.md)). `docker/render-api.yaml` is ready for the day it is paid.

**Without a malware scanner, students add every type but ZIP files, and documents are searched for what can run.** FR-EVD-005 asks for a scan before real people's files come in, and no free plan has room for the scanner. Leandre decided on 25 December 2026 that students add photos, CSV tables and files. Every photo is drawn anew. A PDF with scripts, programs, other files or encryption in it is refused, and so is an Office document with macros, embedded programs, or something it fetches when it opens (`active-content.ts`). This finds what a document can start, not every known virus, so it does not replace the scanner. `SAFE_FILES_ONLY` switches this on, and `CLAMAV_HOST` adds the scan.

**Files have limits, so that the free storage does not fill up.** 25 MB a file and 100 MB a student, 50 MB a teaching file, and 4,000 MB for the whole studio, which leaves room for production's backups in the 5 GB of the free plan. Administrators see what is used and change the numbers under Studio settings. Removed files are deleted after 30 days, and uploads that never finished after one (`remove_unused_files`).

**The test site has nothing made up.** Since 25 December 2026 every deployment takes away what `demo.sql` and `demo-people.sql` made (`no-demo.sql`), as Leandre asked. Developers still have it. The automatic people write a course themselves and take it away again.

**Administration stands near the top of the menu, not at its end as drawn.** On a laptop it was below the edge of the screen.

**Short policies in plain words, without a lawyer.** The studio is for RCIL's registered students. The texts are at `/policies` ([policies.md](policies.md)). This differs from NFR-CMP-006 and C7, which ask for legal counsel first. Being internal does not by itself take the studio out of Rwanda's Law No. 058/2021, so OI-01 stays open.

**What has expired is deleted every day.** `delete_expired` keeps to the table in SRS 6.2. Two periods are missing there and are our proposal: internet addresses and notifications for twelve months. The erasure of students' work three years after their programme is done by an administrator, because it cannot be undone. The first one is due three years after the first cohort ends.

**Invitations can be handed over.** An administrator can make a link, a code or a printed sheet for somebody whom an email does not reach. The same for a new password. The link works once, is shown once, stops the one before it, and the audit log says who made it, never what it was.

**A change without an Origin header counts as ours only when `Sec-Fetch-Site` says "same-origin".** TDB 5.4 asks for an Origin check. On 25 December 2026 production refused the first administrator's code because the header was missing or held another address, and the log did not say which. Browsers send both headers and pages can set neither, so the second one answers the same question. Another site's address is still refused, and the CSRF token is still needed. The log now says what the browser sent (`refusedFrom`).

**CodeQL runs beside Semgrep.** Semgrep was chosen because CodeQL costs money for private repositories. For a public one it is free. If the repository becomes private again, `codeql.yml` has to go, unless the plan is paid.

**A wrong password counts towards the lock wherever it is asked for**, and the five links an hour for a new one are counted in the database. Vercel runs several copies of the API, and each has a memory of its own.
