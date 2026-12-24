# Changelog: SRS v1.3, TDB v1.3, Master Build Prompt v2.2

Date: 22 December 2026. Source: "Learning Studio: document conflicts and open issues" (C1 to C38, OI-01 to OI-10).

- **Applied** (29): done, nothing waiting.
- **Provisional** (14): done as a working choice and marked in the text until its owner confirms.
- **Open** (5): the documents carry a working position, but a name, an approval, or advice is still missing.

`DECISIONS-PENDING.md` lists everything in the last two groups.

| Item | Decision applied | Status | Files and sections changed | Requirements |
|---|---|---|---|---|
| C1 | One order of precedence in all three documents: the SRS decides behaviour, the TDB implementation, the Prompt visual design. SRS and TDB clashes on behaviour go to change control. | Provisional | SRS 1.1, 4.1; TDB 3.1, 10; Prompt header, Part 0 rule 4, Part 14, Start now | UI-04 amended |
| C2 | MFA is mandatory for reviewers, course leads, and administrators. | Provisional | SRS 3.1; TDB 5.2, 6.2 (J2), 10, 11 Phase 0, App. B item 7; Prompt Parts 2, 5, 9, 10, 13 | FR-AUTH-005 amended |
| C3 | Each course enrolment has its own set of six milestones. Every outcome names its milestone. | Provisional | SRS 1.4, 3.2, 3.5; TDB 2.1, 4.2, 4.3; Prompt 1.3, 4.11, 5, 8 | FR-MIL-001, FR-MIL-002, FR-STU-002 amended |
| C4 | Portfolio opens through a random link the student can revoke. Papers are listed by default; a verified artifact only with consent. | Provisional | SRS 3.10; TDB 2.2 D, 3.7, 4.2, 4.3, 4.4, 5.3, 6.2 (J28), 8, 11 Phase 4; Prompt Parts 2, 5, 7, 8, 10, 13 | FR-PUB-004, NFR-CMP-003 amended |
| C5 | Erasure takes published work offline. An anonymised copy stays only if chosen, with consent, when publishing. | Provisional | SRS 3.9, 3.10, 6.2; TDB 2.2 D, 4.3, 5.9, 6.2 (J30), 8, 11 Phases 3 and 4; Prompt Parts 5, 7, 8, 9, 10, 13 | FR-PUB-009 added; FR-ADM-007 amended |
| C6 | The audit log keeps IDs only for 7 years. IP addresses move to `audit_ip`, which can be deleted. The erasure test exempts the audit log and backups up to 30 days old. | Provisional | SRS 3.9, 5.6, 6.1, 6.2; TDB 4.2, 4.3, 4.4, 5.8, 5.9, 6.2 (J15), 11 Phase 3 exit, App. B item 28; Prompt Parts 5, 8, 9, 10, 13 | FR-ADM-005, NFR-CMP-002 amended |
| C7 | VirusTotal removed. Test data only until ClamAV runs on a small paid worker. | Provisional | SRS 3.4, 4.2, 7; TDB 1.2, 1.3, 5.5, 6.3, 7.4, 7.8, 11 Phases 1 and 5, App. B item 27, App. C R6; Prompt Parts 5, 7, 11, 13; `docs/costs.md` | FR-EVD-005 amended, Should to Must |
| C8 | The pilot runs in production, after the API and database move to paid plans. Staging holds test data only. | Provisional | SRS 2.5 (C-01), 7; TDB 6.8, 7.1, 7.7, 7.8, 11 Phase 5, App. B item 26, App. C R2 and R3; Prompt Parts 10, 11, 13; `docs/costs.md` | None (C-01 and release plan reworded) |
| C9 | The independent penetration test is done, and its findings closed, before the pilot. | Provisional | SRS 5.2, 7; TDB 6.3, 11 Phase 5, App. B item 3; Prompt Parts 6, 13; `docs/costs.md` | NFR-SEC-007 amended |
| C10 | The projector shows an anonymous label. A first name appears only if the student agrees when they tap Share. | Provisional | SRS 3.13, 5.6; TDB 2.2 E, 3.14, 4.3a, 5.9, 6.2 (J18), 8, 10; Prompt 4.17, Parts 5, 7, 8, 10 | FR-LIV-004, NFR-CMP-005 amended |
| C11 | A student may message only their cohort and the staff assigned to it. Staff may message each other. | Provisional | SRS 3.14; TDB 2.2 F, 4.4, 5.3, 6.2 (J20); Prompt 4.18, Parts 5, 10 | FR-CHT-001, FR-CHT-004 amended |
| C12 | Admins generate any report, course leads those for their own cohorts, funders download only what is released to them. | Provisional | SRS 3.10; TDB 2.1, 4.3, 4.4, 5.3, 6.2 (J29), 8, 11 Phase 4; Prompt 1.5, Parts 5, 7, 8, 10, 13 | FR-PUB-007, FR-PUB-008 amended |
| C13 | The SLA counts elapsed hours. A weekend pause exists as a setting, off by default, and reports that use it are labelled. | Provisional | SRS 1.4, 3.7; TDB 4.3a, 6.7 (test cases), 7.6; Prompt Parts 5, 10, 11 | FR-REV-006, FR-REV-007 amended |
| C14 | Nightly backups kept 30 days from the first day with real data. Weekly while there is test data only. | Applied | SRS 5.3, 6.2; TDB 4.7, 7.5, 7.7, 7.9, App. B item 10, App. C R3; Prompt Parts 6, 8, 11 | NFR-REL-002, NFR-REL-003 amended |
| C15 | Limits apply per account first. Per-IP limits are sized for 60 participants and 15 staff behind one address. | Applied | SRS 5.2, 5.7; TDB 5.4, 6.3, 6.4; Prompt Parts 9, 9A, 10 | NFR-SEC-006, NFR-SCL-003 amended |
| C16 | Staff access is based on `staff_cohorts`. An assigned review also opens that one item. | Applied | SRS 3.1, 3.3, 6.1; TDB 2.1, 2.2 C, 4.2 to 4.5, 5.3, 6.2 (J25), 8, 11 Phases 0 and 2; Prompt Parts 2, 5, 7, 8, 9, 10, 13 | FR-AUTH-011 added; FR-WBK-009 amended |
| C17 | Administrators may verify, with an audit entry. | Applied | TDB 2.2 C, 4.4, 5.3, 5.8, 6.2 (J8), 8; Prompt Parts 7, 8, 10 | None (FR-AUTH-011 covers access) |
| C18 | Peer review is opened for each draft by the course lead. | Applied | SRS 3.6; TDB 4.3, 4.4, 5.3, 6.2 (J26), 8, 11 Phase 2; Prompt Parts 5, 7, 8, 10 | FR-FDB-005 amended |
| C19 | The storage address is allowed in `connect-src` and `img-src`, and nothing else is. | Applied | TDB 5.4, 6.2 (J24), 7.3; Prompt Parts 9, 10, 11 | None |
| C20 | FR-STU-006, FR-WBK-009, and FR-EVD-012 are checked at the Phase 2 exit. | Applied | SRS 7; TDB 11 Phases 1 and 2; Prompt Part 13 | None (release plan reworded) |
| C21 | Engagement Musts are built in Phase 1. Verification celebrations are tested in Phase 2 and publication in Phase 4. | Applied | SRS 7; TDB 6.2 (J8), 9, 11 Phases 1, 2, 4; Prompt Part 13 | None (release plan reworded) |
| C22 | Invitation and password emails in Phase 0, all other notifications in Phase 2. | Applied | SRS 7; TDB 11 Phases 0, 1, 2; Prompt Part 13 | None (release plan reworded) |
| C23 | Every version is kept 30 days, then one a day. Submitted, verified, and published versions are never pruned. | Applied | SRS 3.3, 6.2; TDB 2.2 A, 4.3, 4.7; Prompt Parts 5, 8 | FR-WBK-003 amended |
| C24 | Test coverage target is 100% of critical paths. | Applied | TDB 6.1; Prompt Part 6 | None (SRS NFR-MNT-001 already said this) |
| C25 | The practice sandbox ships to production, flagged and filtered. Only demo data stays out. | Applied | TDB 2.2 G, 4.6, 10, 11 Phase 3; Prompt 4.19, Part 8 | None |
| C26 | The free-phase 99.5% is measured inside the 06:00 to 20:00 CAT window. | Applied | SRS 5.3; TDB 7.6; Prompt Parts 6, 11 | NFR-REL-001 amended |
| C27 | Nothing is built for chat until it is approved. The decision is due at the Phase 2 exit; otherwise chat is deferred. | Applied | SRS 2.5 (C-07), 3.14, 7; TDB 1.3, 2.1, 2.2 F, 2.5, 4.3a, 4.6, 6.4, 8, 10, 11 Phases 2, 3, 5, App. B item 21; Prompt 4.18, Parts 5, 7, 8, 10, 13 | FR-CHT-009 amended |
| C28 | Draft text on the dark theme is #B79BFF. #7C3AED stays as the fill. | Applied | TDB 3.2, 3.9; Prompt 4.2 | None |
| C29 | A verified version is locked. A new version can be added, and the old one stays valid while the new one is reviewed. | Applied | SRS 3.4; TDB 4.3, 5.1, 6.2 (J27), 8, 11 Phase 2; Prompt Parts 5, 7, 8, 10 | FR-EVD-010 amended |
| C30 | Promote needs every required outcome in the course. | Applied | SRS 3.10; TDB 6.2 (J12), 11 Phase 4; Prompt Parts 5, 7 | FR-PUB-001 amended |
| C31 | A course lead or admin approves publication, never a reviewer. | Applied | SRS 3.10; TDB 2.2 D, 5.3, 6.2 (J12), 8, 11 Phase 4; Prompt 1.5, Parts 5, 7, 10, 13 | FR-PUB-003 amended |
| C32 | Accepting the emailed invitation verifies the address. It is verified again only if it changes. | Applied | SRS 3.1; TDB 4.3, 5.2, 6.2 (J1), 8, 11 Phase 0; Prompt Parts 5, 7, 8, 10 | FR-AUTH-003 amended |
| C33 | Writing pace is a Must. | Applied | SRS 3.3; Prompt Part 5 | FR-WBK-005 amended, Should to Must |
| C34 | The achievement is "first 10 field photos", with or without location. Location stays opt-in. | Applied | SRS 3.12; TDB 3.10; Prompt 4.7 | FR-ENG-002 amended |
| C35 | The button says "Create my account" everywhere. | Applied | SRS 4.1 | UI-11 amended |
| C36 | CSV, R, RMD, TXT, and MD files must be valid UTF-8 with no NUL or binary content. Binary types are checked by magic bytes. | Applied | TDB 1.3, 2.2 B, 5.5, 6.3, 11 Phase 1; Prompt Parts 7, 9 | None |
| C37 | FR-ENG-009 and FR-ENG-010 added to the Prompt list. | Applied | Prompt Part 5 | None (both already in the SRS) |
| C38 | Demo cohort is 21 students (18 on track, 3 needing conversation) plus 3 test fixtures. PDF tooling is added in Phase 4. | Applied | TDB 1.3, 6.2 (J10), 6.6, 11 Phases 1 and 4; Prompt Parts 8, 10, 13 | None |
| OI-01 | No real personal data until counsel confirms the hosting location and any registration. Frankfurt stays the plan, with test data only. | Provisional | SRS 5.6, 7, 8.2; TDB 5.9, 7.2, 11 Phase 0, App. B item 25, App. C R11; Prompt Parts 6, 11 | NFR-CMP-006 added |
| OI-02 | Default health rules adopted. Evidence uploads count as activity; streaks never do. Reviewed with course leads after the pilot. | Applied | SRS 3.8, 8.2; TDB 2.4, 6.2 (J10); Prompt Part 5 | FR-ANL-001 amended |
| OI-03 | The retention table is ready to approve, with C5, C6, and C23 applied. Direct and staff-only messages are kept 12 months from sending. Deadline moved to Phase 3. | Open | SRS 3.14, 6.2, 8.2; TDB 2.2 F, 4.3a; Prompt 4.18 | FR-CHT-006 amended |
| OI-04 | No co-editing in v1.0. | Applied | SRS 3.3, 3.13, 8.2; Prompt Part 5 | FR-WBK-011 amended, Could to Won't; co-editing part of FR-LIV-011 Won't |
| OI-05 | No single sign-on in v1.0. | Applied | SRS 3.1, 8.2; Prompt Part 5 | FR-AUTH-010 amended, Could to Won't |
| OI-06 | As C27. If approved, cohort and staff channels come first and direct messages later. | Open | SRS 8.2; TDB 2.2 F, 2.5, 11 Phase 3; Prompt 4.18 | None beyond C27 |
| OI-07 | No AI provider is chosen. | Applied | SRS 8.2; `docs/decisions.md` | None |
| OI-08 | Three starter tracks; only "Protecting student data" is mandatory. Owner names are blanks to fill in. | Open | SRS 8.2; TDB 4.6, App. C R21; Prompt 4.19 | None |
| OI-09 | Plan for 60 people and one projector, about 0.5 Mbit/s each way plus slides. Venue tested before the Phase 2 build; slides offered as an offline PDF. | Open | SRS 7, 8.2; TDB 3.14, 7.4, 11 Phase 2; Prompt 4.17, Part 13 | None |
| OI-10 | Leandre approved the redesigned studio screens as the look to build from on 22 December 2026. The 20 screens drawn afterwards wait for review by Leandre. The product owner name is a blank to fill in. | Open | SRS Document Control, 4.1, 8.2; TDB 3.1, 3.2, 3.4, 3.8, 11 Phase 0; Prompt 4.2, 4.3, 4.10, 4.11, 4.15, 4.16, Part 13 | UI-15 amended |

## Where items affected each other

| Items | What was unclear | What the documents now say |
|---|---|---|
| C3 with FR-MIL-002 | Staff Verification is a stage, but normally no outcome belongs to it | It completes when every required outcome in the course is verified. A stage with no required outcomes shows "Not part of this course" |
| C5 with C6 | Published work must go, but the audit log must stay | Published work is deleted; audit entries stay with IDs only |
| C7 with FR-EVD-005 | Scanning was only a Should, yet real uploads depend on it | Raised to Must. ClamAV runs in local and CI containers, so it can be tested in Phase 1 |
| C8 with C14 and C26 | Free-phase rules did not fit a pilot on paid hosting | Free-phase rules now cover test data only |
| C29 with FR-EVD-009 | "Until the new one is reviewed" did not say what happens if the new version is not verified | The earlier verified version stays valid |
| OI-04 with FR-LIV-011 | One requirement held two features | Several projection views stay Could; co-editing is Won't |

## Assumptions made

1. **Portfolio address (C4).** The address is `/portfolio/:slug/:token`. The slug is random words, never the student's name, and the token gives access. The full link is shown once, because only its hash is stored.
2. **Anonymised copies (C5).** An administrator checks the text for identifying details before the copy goes back online.
3. **IP addresses (C6).** They are deleted on erasure. No maximum period is set, because the review gives none; see `DECISIONS-PENDING.md`.
4. **Report release (C12).** Only an administrator releases a report to a funder.
5. **Per-IP limits (C15).** Worked out for 75 people, using the 15-staff limit in SRS A-01: 225 event streams (75 x 3), 300 sign-ins per 15 minutes (75 x 4), 600 public pages per minute (75 x 8). The multipliers for sign-in and public pages are my estimates; all are settings.
6. **Assigning staff to cohorts (C16).** Administrators only, because it gives access to student work. `cohorts.lead_id` stays as a contact and gives no access.
7. **Peer review (C18).** The flag is on artifacts, because the status it sets is an artifact status.
8. **Demo fixtures (C38).** The 3 fixtures sit in their own cohort, so the demo cohort shows exactly 18, 3, and 0.
9. **Scanner setting (C7).** Production refuses uploads while `CLAMAV_HOST` is unset or the scanner is down.
10. **Knock-on schema.** `review_items.enrollment_id`, `artifacts.verified_version`, `workbook_versions.retained_reason`, `report_releases`, and `email_changes` were added so the rules above can be enforced.
11. **Event stream (C22).** With notifications moved to Phase 2, the Phase 1 upload screen polls for the scan result.
12. **Restored backups (C6).** Erasures are run again after a restore, otherwise a restore would bring erased people back.
13. **Revision author.** The rows say "Leandre, edited by Claude". Change this if another name should stand there.
14. **Approved screens (OI-10).** Three written rules were changed to match them: the light-theme focus ring is #0B6EA8, Revision Needed text on the dark theme is #FF7A7A, and illustrations are filled instead of line drawings. The numbers on the screens, such as a cohort of 24, are examples.

## Repairs made while rebuilding the files

The SRS and TDB v1.2 existed only as PDFs, so `SRS.md` and `TDB.md` were rebuilt from them. Some v1.2 text was broken in the PDFs themselves and was repaired without changing its meaning: the brand and status colour tables in TDB 3.2 (values taken from Prompt 4.2), split table rows (SRS 2.3; TDB 3.1, 3.3, 3.5, 3.10, 5.1, 5.4, 9, App. C R14), the heading of SRS 3.5, merged bullets, and missing spaces and hyphens.

## Seen but not changed

- **Error reports in the browser.** Under the CSP in TDB 5.4, the browser may only contact the app and the storage address, so Sentry reports sent straight from the browser would be blocked. They need to pass through the app's own address. This was not in the review.
- **Versions.** Next.js 15 and Node.js 22 are unchanged. The Phase 0 plan recommends newer versions; that is a separate decision.
