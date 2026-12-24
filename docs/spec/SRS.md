# Software Requirements Specification

RCIL Learning Studio: Dual-Perspective Learning & Operations Platform

**Document ID:** RCIL-LS-SRS-001 **Version:** 1.3 (Issued for Approval) **Date:** 22 December 2026 **Classification:** Internal, Confidential **Standard followed:** ISO/IEC/IEEE 29148:2018 (structure adapted) **Author:** Izere Shema Leandre, Chief Technology Officer, RCIL

## Document Control

| Field | Detail |
|---|---|
| Document owner | Izere Shema Leandre, CTO |
| Related documents | RCIL-LS-TDB-002 v1.3 (Technical Design Blueprint & Build Prompts), RCIL Studio Platform Architecture Brief |
| Review cycle | Reviewed at the end of every release phase; changes tracked in the revision history |
| Approval status | Pending |
| Product owner | ____________________ (name to be filled in, OI-10) |
| Build prompt | RCIL-LS-PROMPT-003, Master Build Prompt v2.2 (brief for the AI coding agent, including the full UI/UX system) |

### Revision History

| Version | Date | Author | Summary |
|---|---|---|---|
| 0.1 | 09 Dec 2026 | I. S. Leandre | Initial draft from the Platform Architecture Brief |
| 1.0 | 16 Dec 2026 | I. S. Leandre | Full specification issued for approval |
| 1.1 | 16 Dec 2026 | I. S. Leandre | Added engagement and experience requirements (group ENG), brand-aligned interface requirements (Studio Glow direction), PWA and effects-control requirements. No existing requirement ID changed. |
| 1.2 | 20 Dec 2026 | I. S. Leandre | Product-owner and team feedback incorporated: Live Studio dual-mode (learning and presentation) with a companion Projection View (group LIV); teaching-resource and presentation file upload (FR-EVD-011 to 013); in-platform Team Chat, subject to engineering feasibility advice (group CHT); staff-only Learning Space (group SLS); AI-readiness of the architecture without delivering AI features (group AIR); UI 0.5 interaction standard (UI-10 to UI-15, NFR-USE-007). Clarified out of scope: video conferencing. Amended text, same ID: NFR-USE-005. No other existing requirement ID changed. |
| 1.3 | 22 Dec 2026 | Leandre, edited by Claude | Reconciled with TDB-002 and PROMPT-003 after the review of 22 Dec 2026 (38 conflicts, 10 open issues). One order of precedence; MFA for all staff; milestones counted per course enrolment; staff access by assigned cohort; publishing, reports, erasure, and retention rules made consistent; malware scanning required before real uploads; pilot in production on paid hosting; penetration test before the pilot; release plan corrected. New: FR-AUTH-011, FR-PUB-009, NFR-CMP-006. No ID was renumbered. Choices still waiting for their owner are marked **[Provisional: awaiting ...]** and listed in `docs/DECISIONS-PENDING.md`; every change is in `docs/CHANGELOG-v1.3.md`. |

This document is not yet approved, so all agreed changes went into this one version. After approval, each change needs a change request (TDB-002, Appendix D).

### Approval Record

| Role | Name | Decision | Signature | Date |
|---|---|---|---|---|
| Author / Technical Owner | Izere Shema Leandre | Submitted |  | 16 Dec 2026 |
| Approver |  |  |  |  |
| Approver |  |  |  |  |

## 1. Introduction

### 1.1 Purpose

This document defines what the RCIL Learning Studio shall do, who it serves, and how well it must do it. It is the contract between the business needs of RCIL and the engineering work that follows. Every feature built, tested, and released must trace back to a numbered requirement here. Anything not listed is out of scope until a change request amends this document.

**Order of precedence.** The SRS (RCIL-LS-SRS-001) decides behaviour. The TDB (RCIL-LS-TDB-002) decides implementation. The Master Build Prompt (RCIL-LS-PROMPT-003) decides visual design. If the SRS and the TDB disagree about behaviour, the question goes to change control (TDB-002, Appendix D) and is not guessed. **[Provisional: awaiting Leandre / CTO]**

### 1.2 Product Vision

Most learning platforms act as filing cabinets: a trainee uploads a file, receives a grade, and the work disappears. RCIL operates as a research studio, so its platform must behave like one. The Learning Studio is a live workbench where trainees write, collect evidence, and build a verifiable research portfolio, while staff see the same work in real time and review it through a structured queue. One data layer, two perspectives: **My Studio** for students and **Review & Operations Studio** for staff.

### 1.3 Scope

#### In scope

- Authenticated web application with role-based portals (Student, Reviewer, Course Lead, Administrator, Funder/Partner read-only, Public portfolio viewer).
- Live research workbook with writing analytics.
- Evidence Board with outcome tagging.
- Six-course pathway (RES 101 to RES 606) with modules, outcomes, and milestones.
- Evidence approval and verification queue with turnaround (SLA) tracking.
- Cohort health analytics and output metrics.
- Course and rubric builder.
- Publishing of verified work as shareable research papers and portfolios (HTML and PDF).
- Accreditation and funder report exports.
- Notifications, audit logging, and administration.

**Also in scope (added in v1.2):** the Live Studio in two modes, learning and presentation, with a companion Projection View that shows what a participant is filling in while the host teaches; upload of teaching resources and presentation files; an in-platform Team Chat space (conditional on engineering feasibility advice, OI-06); a staff-only Learning Space for training staff on the platform and on research skills; AI-readiness of the architecture (extension points only, no AI feature is delivered); and the UI 0.5 interaction and navigation standard.

**Also in scope (added in v1.1):** the engagement layer (weekly writing ring, week streak, outcome constellation, achievements, celebrations, optional Pulse feed, rule-based Studio Guide), an installable progressive web app (PWA) with an offline shell, and the Calm mode, Reduce effects, and Data-saver controls.

#### Out of scope for v1.0

- Native mobile applications (the web app shall be fully responsive instead).
- Payment processing and subscription billing for learners (hosting subscription is an infrastructure matter, not a product feature).
- Video and audio conferencing. The Live Studio (FR-LIV) shares exercise content and slides only; it carries no audio or video streams.
- Automated AI grading of student work.
- Delivery of any AI feature in v1.x. The architecture is made AI-ready (FR-AIR) so a feature can be added later through change control; the current scope is accepted on currently available resources and investment.
- Integration with third-party LMS products (Canvas, Moodle, Blackboard).

### 1.4 Definitions and Abbreviations

| Term | Meaning |
|---|---|
| Artifact | Any uploaded or written item of research output: notes, CSV data, R scripts, photo logs, draft text |
| Evidence | An artifact bound to a specific learning outcome |
| Outcome | A measurable learning objective defined in a course module (for example, Outcome 1.2: Random Quadrat Sampling) |
| Workbook | The student's live, in-browser Markdown/HTML writing environment |
| Milestone | One of six research stages, counted separately for each course a student is enrolled in (see FR-MIL-001) |
| Verification | A staff decision that an artifact meets professional standard |
| SLA | Service-level target for time from evidence submission to first staff response, in elapsed hours (target 24 hours; see FR-REV-006) |
| Cohort | A group of students enrolled together and tracked as one unit |
| Real-World Lens | A badge linking an assignment to an RCIL professional practice or protocol |
| RBAC | Role-Based Access Control |
| RLS | Row-Level Security (database-enforced access rules) |
| MoSCoW | Priority scale: Must, Should, Could, Won't (this release) |
| Live Session | A scheduled or ad hoc class event hosted by staff for a cohort, in Learning mode or Presentation mode |
| Projection View | A read-only full-screen companion view, for a projector or second screen, that mirrors the exercise a participant has chosen to share |
| Host | Staff member (reviewer, course lead or administrator) who runs a Live Session |
| Exercise | A prompt, with optional data file and time box, that students complete during a Live Session |
| Channel | A Team Chat conversation space with a defined membership (cohort, course, staff, direct, or session) |
| Learning Space | The staff-only area of the platform for training staff (tracks, lessons, knowledge checks, practice sandbox) |
| AI seam | A defined internal interface through which any future AI capability would be called; disabled in v1.x |

### 1.5 References

1. RCIL Learning Studio Platform Architecture Brief (source document).
2. ISO/IEC/IEEE 29148:2018, Requirements Engineering.
3. OWASP Application Security Verification Standard (ASVS) 4.0.
4. WCAG 2.2, Level AA.
5. Republic of Rwanda, Law No. 058/2021 on the Protection of Personal Data and Privacy (legal counsel to confirm applicability and obligations; see OI-01).

## 2. Overall Description

### 2.1 Product Perspective

The Studio is a new, standalone, internally owned web platform. It replaces the scattered combination of spreadsheets, email threads, shared folders, and timesheet tools currently used to run training cohorts. It is a single-tenant system in v1.0 (one organisation: RCIL), designed so that multi-tenancy can be added later without restructuring the data model.

### 2.2 Product Functions (summary)

1. Identity, roles, and access control.
2. Student workbook with real-time writing analytics.
3. Evidence Board with outcome tagging.
4. Course pathways, modules, outcomes, and milestones.
5. Staff feedback loop with inline comments and revision prompts.
6. Evidence approval and verification queue.
7. Cohort health and turnaround analytics.
8. Course and rubric builder.
9. Promote-to-Research-Paper publishing pipeline and portfolio.
10. Accreditation and funder exports.
11. Notifications, audit trail, and platform administration.
12. Live Studio in Learning and Presentation modes with a companion Projection View.
13. Teaching resources and presentation file upload.
14. Team Chat space (subject to feasibility advice).
15. Staff-only Learning Space.
16. AI-ready extension points (no AI feature delivered).

### 2.3 User Classes

| User class | Description | Technical skill | Primary goal |
|---|---|---|---|
| Student (Research Trainee) | Enrolled learner in one or more of the six courses | Basic to moderate | Write, collect evidence, get verified, publish a portfolio |
| Reviewer (Researcher / Mentor) | Staff member who assesses submissions | Moderate | Review quickly, give clear feedback, meet SLA |
| Course Lead | Owns a course and its cohort | Moderate | Monitor cohort health, assign reviews, manage rubrics |
| Administrator | Platform and programme administrator | Moderate to high | Manage users, courses, exports, settings |
| Funder / Partner (read-only) | External or internal stakeholder with granted access | Basic | See aggregate impact and approved portfolios |
| Public Visitor | Anyone with a published portfolio link | Basic | View a published research paper or portfolio |

### 2.4 Operating Environment

- Modern evergreen browsers: Chrome, Edge, Firefox, Safari (latest two major versions); mobile Safari and Chrome on current OS versions.
- Responsive from 360 px width upward.
- Hosted on cloud platform-as-a-service (see TDB-002 for the hosting plan).
- Must remain usable on slow and intermittent connections typical of field conditions in Rwanda (see NFR-PERF-004 and NFR-REL-004).

### 2.5 Design and Implementation Constraints

- **C-01** Development, staging, and testing shall run on free-tier hosting with test data only. The pilot shall run in production on a paid API and database plan. **[Provisional: awaiting Leandre / CTO (cost)]** The architecture shall not depend on features that only exist in paid tiers, and shall migrate to paid tiers by configuration, not rewrite.
- **C-02** All personal data shall be stored in a single primary database with encryption at rest.
- **C-03** The system shall use open, widely supported technologies to avoid vendor lock-in.
- **C-04** Uploaded files shall be size-limited and type-restricted (see FR-EVD-004).
- **C-05** The platform shall be English-first, with the interface built for later localisation (Kinyarwanda, French).
- **C-06** The architecture, identity model, and data model shall not prevent adding AI features later (see FR-AIR). No AI cost or capability is committed in v1.x.
- **C-07** Live Studio and Team Chat shall fit within the free-tier envelope during testing (see NFR-SCL-003). If the Live Studio cannot, it shall ship behind a feature flag with a degraded mode. If Team Chat cannot, it is deferred (FR-CHT-009). Neither case affects any other requirement.

### 2.6 Assumptions and Dependencies

- **A-01** Initial cohort size is about 20 to 60 students and fewer than 15 staff users; growth to 500 students is a design target.
- **A-02** Users have an email address that can receive verification messages.
- **A-03** Internet access is available at least intermittently; offline drafting is a supporting feature, not a guarantee.
- **A-04** RCIL staff will supply course content, outcomes, and rubrics before pilot launch.
- **A-05** Third-party services (hosting, email delivery, object storage) remain available at the free tier during testing.
- **A-06** The Live Studio engineers advise on the feasibility, scope, and cost of Team Chat before its build starts (OI-06).
- **A-07** A Projection View runs in an ordinary browser on a projector or second screen; no special hardware is required.
- **A-08** Staff supply the first Learning Space tracks before the staff pilot (OI-08).

## 3. Functional Requirements

Priority uses MoSCoW. Requirement IDs are permanent: they are never reused, and retired requirements are marked withdrawn.

### 3.1 Identity, Authentication, and Access (AUTH)

| ID | Requirement | Priority |
|---|---|---|
| FR-AUTH-001 | The system shall allow users to sign in with email and password. | Must |
| FR-AUTH-002 | Accounts shall be created by invitation only; there is no open public sign-up. | Must |
| FR-AUTH-003 | Accepting the emailed invitation shall count as verifying the email address. If the address is changed later, the new address shall be verified before it is used for sign-in. (Amended in v1.3) | Must |
| FR-AUTH-004 | The system shall support password reset by time-limited, single-use link. | Must |
| FR-AUTH-005 | Multi-factor authentication (TOTP) shall be mandatory for every staff account: reviewers, course leads, and administrators, because all three can read unpublished student work. It shall be available to students. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO]** | Must |
| FR-AUTH-006 | The system shall enforce role-based access with these roles: student, reviewer, `course_lead`, admin, funder, and public (unauthenticated, published content only). | Must |
| FR-AUTH-007 | A user shall be able to hold more than one role (for example, a reviewer who is also a course lead). | Should |
| FR-AUTH-008 | The system shall lock an account temporarily after repeated failed sign-ins and notify the user. | Must |
| FR-AUTH-009 | Users shall be able to view and revoke their active sessions. | Should |
| FR-AUTH-010 | The system shall support single sign-on with Google Workspace or Microsoft for staff. Not in v1.0 (OI-05). (Amended in v1.3) | Won't (this release) |
| FR-AUTH-011 | Reviewers and course leads shall see student work only in cohorts they are assigned to. An individually assigned review shall also give access to that one item. Administrators may see all student work, and their access outside an assigned cohort is audited. (Added in v1.3) | Must |

### 3.2 Student Dashboard: "My Studio" (STU)

| ID | Requirement | Priority |
|---|---|---|
| FR-STU-001 | The dashboard shall show the student's six-course pathway with completion state for each course. | Must |
| FR-STU-002 | The dashboard shall show the current milestone of the course the student is working on, upcoming deadlines, outstanding revision requests, and a clear "next action" card. (Amended in v1.3) **[Provisional: awaiting course leads and CTO]** | Must |
| FR-STU-003 | The dashboard shall show the percentage of outcomes verified across all six courses. | Must |
| FR-STU-004 | The dashboard shall show writing statistics: words written, words against target, and pace in words per hour. | Must |
| FR-STU-005 | The dashboard shall list portfolio-ready artifacts. | Should |
| FR-STU-006 | The student shall be able to see all staff feedback in one integrated pane. | Must |

### 3.3 Live Workbook (WBK)

| ID | Requirement | Priority |
|---|---|---|
| FR-WBK-001 | The system shall provide a rich in-browser editor supporting Markdown and sanitised HTML. | Must |
| FR-WBK-002 | The editor shall autosave at an interval of no more than 5 seconds and on every pause in typing. | Must |
| FR-WBK-003 | The editor shall keep version history and allow restoring any kept version. Every version shall be kept for 30 days, then one snapshot per day. A version that was submitted, verified, or published shall never be pruned. (Amended in v1.3) | Must |
| FR-WBK-004 | The editor shall show a live word counter against the module target, for example "3,420 / 4,000 words written". | Must |
| FR-WBK-005 | The system shall calculate writing pace (words per hour) from active writing time, excluding idle periods longer than 5 minutes. (Amended in v1.3) | Must |
| FR-WBK-006 | The workbook shall be divided into sections (Introduction, Methodology, Findings, and others defined by the course), each with a maturity state: Outline, Drafting, Revising, Final. | Must |
| FR-WBK-007 | Students shall be able to insert data tables, images, citations, and links to Evidence Board items inside the workbook. | Must |
| FR-WBK-008 | The system shall support citation management with inline references and an auto-generated bibliography. | Should |
| FR-WBK-009 | Staff shall be able to open the workbooks of students in cohorts they are assigned to, and any workbook section individually assigned to them for review, in read-only mode, and leave inline comments. (Amended in v1.3) | Must |
| FR-WBK-010 | The editor shall handle connection loss by saving locally and syncing when the connection returns, with a visible sync indicator. | Must |
| FR-WBK-011 | Real-time co-editing between two or more users shall be supported for peer collaboration. Not in v1.0 (OI-04). (Amended in v1.3) | Won't (this release) |
| FR-WBK-012 | All HTML content shall be sanitised server-side before storage and again before rendering. | Must |

### 3.4 Evidence Board (EVD)

| ID | Requirement | Priority |
|---|---|---|
| FR-EVD-001 | Students shall upload artifacts by drag-and-drop or file picker. | Must |
| FR-EVD-002 | Each artifact shall be bound to at least one learning outcome at upload. | Must |
| FR-EVD-003 | Each artifact shall carry metadata: title, description, type, capture date, optional location, and uploader. | Must |
| FR-EVD-004 | Permitted file types: CSV, XLSX, R, RMD, PDF, DOCX, TXT, MD, PNG, JPG, HEIC, and ZIP. Maximum 25 MB per file. Executable and script-host types shall be rejected. | Must |
| FR-EVD-005 | Every uploaded file shall be scanned for malware before it becomes available to staff. No real student file shall be accepted until a private scanner (ClamAV on a small paid worker) is running. Until then the platform accepts test data only. Student files shall never be sent to a public scanning service. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO (cost)]** | Must |
| FR-EVD-006 | The Evidence Board shall show coverage: which outcomes have evidence, which are verified, and which are empty. | Must |
| FR-EVD-007 | Each artifact shall carry a status: Draft/Working, Under Review, Peer Reviewed, Revision Needed, or Verified Outcome. | Must |
| FR-EVD-008 | CSV artifacts shall be previewed in-browser as a table, and images as a gallery. | Should |
| FR-EVD-009 | A student shall be able to replace an artifact; prior versions shall be retained. | Must |
| FR-EVD-010 | A verified version of an artifact shall be locked and cannot be edited or deleted. The student may add a new version, which shall be reviewed. The earlier verified version stays valid until the new one has been reviewed, and remains valid if the new one is not verified. (Amended in v1.3) | Must |
| FR-EVD-011 | In addition to the types in FR-EVD-004, the system shall accept PPTX presentation files. Macro-enabled Office formats (PPTM, DOCM, XLSM) shall be rejected. | Must |
| FR-EVD-012 | Reviewers, course leads, and administrators shall upload teaching resources (slides, handouts, datasets) of up to 50 MB (configurable), attach them to a course module or a Live Session, and students shall see them read-only. Teaching resources follow the same type checks and scanning as FR-EVD-004 and FR-EVD-005. | Must |
| FR-EVD-013 | PDF resources and slides shall be viewable in the browser without download. PPTX shall be offered as download in the free phase, and converted to a viewable PDF by a background job once a conversion worker is available. | Should |

### 3.5 Courses, Modules, and Milestones (CRS, MIL)

| ID | Requirement | Priority |
|---|---|---|
| FR-CRS-001 | The system shall hold six courses: RES 101 Research Methods & Applied Writing; RES 202 Field Surveys & Data Methods; RES 303 Quantitative Analysis & R Programming; RES 404 Environmental Policy Briefs & Case Analysis; RES 505 Qualitative Fieldwork & Research Ethics; RES 606 Research Paper & Output Capstone. | Must |
| FR-CRS-002 | Each course shall contain ordered modules, each module containing outcomes, a word-count threshold, deadlines, and linked resources. | Must |
| FR-CRS-003 | Prerequisite rules shall be configurable per course (for example, RES 606 requires RES 101 to 505 verified). | Should |
| FR-CRS-004 | Each assignment may display a Real-World Lens badge naming the RCIL professional practice or protocol it mirrors, for example "Standard Operating Field Protocol, RCIL Fieldwork Manual v4.2, in collaboration with REMA Rwanda". | Must |
| FR-MIL-001 | Each course enrolment shall have its own set of six milestones, shown in this order: Literature Review, Methodology, Data Protocols, Analysis Plan, Evidence Synthesis, Staff Verification. Every learning outcome shall name the milestone it belongs to. A student enrolled in all six courses therefore has six sets of six. (Amended in v1.3) **[Provisional: awaiting course leads and CTO]** | Must |
| FR-MIL-002 | A milestone shall be marked complete only when every required outcome that belongs to it in that course is a Verified Outcome. Staff Verification shall be complete only when every required outcome in the course is a Verified Outcome. A milestone with no required outcomes in a course shall be shown as "Not part of this course" and left out of progress. (Amended in v1.3) **[Provisional: awaiting course leads and CTO]** | Must |
| FR-MIL-003 | Progress bars for every student and milestone shall be visible to staff and the student. | Must |

### 3.6 Feedback Loop (FDB)

| ID | Requirement | Priority |
|---|---|---|
| FR-FDB-001 | Reviewers shall be able to attach inline comments to a workbook text range or to an artifact. | Must |
| FR-FDB-002 | Reviewers shall be able to issue an explicit revision prompt stating what must change. | Must |
| FR-FDB-003 | Students shall be able to reply to a comment and mark a revision as resubmitted. | Must |
| FR-FDB-004 | Comment threads shall have states: open, addressed, resolved. | Must |
| FR-FDB-005 | Students shall be able to give structured peer feedback on a classmate's draft only when the course lead has enabled peer review for that draft; peer feedback shall set the artifact status Peer Reviewed. (Amended in v1.3) | Should |

### 3.7 Staff Review & Operations Studio (REV)

| ID | Requirement | Priority |
|---|---|---|
| FR-REV-001 | The system shall provide an Evidence Approval Queue, grouped by course and module. | Must |
| FR-REV-002 | Reviewers shall be able to filter and sort the queue by status, student, course, module, age, and SLA risk. | Must |
| FR-REV-003 | Reviewers shall act in one step from the queue with three actions: Verify, Request Revision, Leave Feedback. | Must |
| FR-REV-004 | Support batch review: select several artifacts and apply an action with a shared comment. | Should |
| FR-REV-005 | Course leads shall assign and reassign reviews to specific reviewers, and the queue shall show the assignee. | Must |
| FR-REV-006 | Every submission shall record time of submission and time of first staff response so that turnaround can be measured. Turnaround shall count elapsed hours, including nights and weekends. A setting may pause the clock at weekends; it is off by default, and any report that uses it shall say so. (Amended in v1.3) **[Provisional: awaiting course leads]** | Must |
| FR-REV-007 | The system shall flag submissions approaching the SLA threshold (default: 80% of 24 elapsed hours). (Amended in v1.3) **[Provisional: awaiting course leads]** | Must |
| FR-REV-008 | The system shall flag students whose progress or writing output has plateaued for a configurable period. | Should |
| FR-REV-009 | Status colours shall follow the legend: Verified (green), Under Review (orange), Peer Reviewed (yellow), Revision Needed (red), Draft/Working (purple). | Must |

### 3.8 Analytics (ANL)

| ID | Requirement | Priority |
|---|---|---|
| FR-ANL-001 | The Cohort Health Monitor shall classify each student as On Track, Needs Conversation, or At Risk using documented, configurable rules, and display counts per class. The default rules are in TDB-002, Part 2.4. Evidence uploads count as activity. Streaks shall never be used. (Amended in v1.3) | Must |
| FR-ANL-002 | The system shall display average turnaround against target, for example "Average Turnaround: 14 hours / Target: 24 hours". | Must |
| FR-ANL-003 | The system shall display aggregate output: total words written, data artifacts uploaded, and evidence coverage against outcomes. | Must |
| FR-ANL-004 | The system shall report per-reviewer turnaround, feedback loops closed, and queue load. | Should |
| FR-ANL-005 | Course completion rate and outcome coverage shall be available per cohort and per course. | Must |
| FR-ANL-006 | All analytics shall be filterable by date range, course, and cohort. | Should |
| FR-ANL-007 | The system shall record the number of student outputs adopted into live RCIL research briefs or community initiatives. | Could |

### 3.9 Course & Rubric Builder, Administration (ADM)

| ID | Requirement | Priority |
|---|---|---|
| FR-ADM-001 | Administrators and course leads shall create and edit courses, modules, outcomes, rubrics, word thresholds, partner cases, and deadlines without developer involvement. | Must |
| FR-ADM-002 | Editing a published course shall create a new version; existing students stay on the version they started. | Should |
| FR-ADM-003 | Administrators shall invite, deactivate, and change roles for users, and manage cohorts. | Must |
| FR-ADM-004 | The system shall support bulk invitation by CSV. | Should |
| FR-ADM-005 | The system shall keep an immutable audit log of security-relevant and decision-relevant actions (sign-in, role change, verification, deletion, export). The log shall hold IDs, never names or email addresses. IP addresses shall be kept in a separate store that can be deleted. (Amended in v1.3) **[Provisional: awaiting CTO with legal counsel]** | Must |
| FR-ADM-006 | Administrators shall configure SLA targets, cohort-health thresholds, file limits, and email templates. | Should |
| FR-ADM-007 | Administrators shall be able to export a user's data and erase or anonymise a user on request, subject to the retention rules in 6.2. Erasure shall take published work offline unless the student chose an anonymised copy under FR-PUB-009. (Amended in v1.3) **[Provisional: awaiting CTO with legal counsel]** | Must |

### 3.10 Publishing, Portfolio, and Exports (PUB)

| ID | Requirement | Priority |
|---|---|---|
| FR-PUB-001 | A student shall see a "Promote to Complete Research Paper" action that is enabled only when every required outcome in the course is Verified. (Amended in v1.3) | Must |
| FR-PUB-002 | Promotion shall compile selected workbook sections and verified artifacts into a single formatted paper, generated as HTML and PDF. | Must |
| FR-PUB-003 | Promotion shall require approval by a course lead or an administrator before the paper can be made public. A reviewer shall not approve a publication. (Amended in v1.3) | Must |
| FR-PUB-004 | Each student shall have a portfolio page behind a random share link that can be revoked. Published papers shall be listed by default. A verified artifact shall appear only when the student has agreed to show that artifact. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO]** | Must |
| FR-PUB-005 | Public pages shall never expose private data (email, internal comments, unverified artifacts). | Must |
| FR-PUB-006 | Every published artifact shall show a verification stamp: verifier, date, and course outcome. | Should |
| FR-PUB-007 | Accreditation and funder reports (PDF and CSV) shall cover cohort progress, verified outcome counts, and training-efficacy metrics. Administrators may generate any report. Course leads may generate reports for their own cohorts only. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO]** | Must |
| FR-PUB-008 | Funder users shall view aggregate dashboards and approved portfolios only, never raw student drafts. They may download only the reports that have been released to them. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO]** | Must |
| FR-PUB-009 | When publishing, the student shall be asked whether an anonymised copy may stay online if their account is later erased. The answer shall be no unless the student chooses yes, and the consent shall be recorded. (Added in v1.3) **[Provisional: awaiting CTO with legal counsel]** | Must |

### 3.11 Notifications (NTF)

| ID | Requirement | Priority |
|---|---|---|
| FR-NTF-001 | The system shall send in-app and email notifications for: new feedback, revision requested, verification, assignment of review, approaching SLA, invitation, and password events. | Must |
| FR-NTF-002 | Users shall control which non-critical notifications they receive. | Should |
| FR-NTF-003 | A daily digest option shall be available for staff. | Could |

### 3.12 Engagement and Experience (ENG)

Engagement features make progress visible and rewarding for students while staying private, kind, and optional.

| ID | Requirement | Priority |
|---|---|---|
| FR-ENG-001 | The system shall show a weekly writing ring against a goal in words set by the student, and a week streak that counts weeks with at least one meaningful writing session. One automatic rest week per term shall not break the streak. | Must |
| FR-ENG-002 | Each verified outcome shall light a star in the student's personal Outcome Constellation, and a completed course shall complete a named constellation. Achievements shall be awarded for: first 500 words, first verified outcome, first 10 field photos (with or without location), first verified CSV, five closed revision loops, course completion, and first publication. Adding a location stays optional. (Amended in v1.3) | Must |
| FR-ENG-003 | The system shall show a celebration moment on verification, milestone completion, and first publication, and a ring flash at 25, 50, 75, and 100 percent of a word target. | Must |
| FR-ENG-004 | Settings shall provide Calm mode (turns off gamified elements), Reduce effects, and Data-saver (turn off ambient animation, confetti, parallax, blur, and automatic image loading). | Must |
| FR-ENG-005 | An opt-in Pulse feed shall show cohort wins only when both the student and the course lead have enabled it. There shall be no public leaderboards. | Should |
| FR-ENG-006 | A rule-based Studio Guide shall offer at most two nudges per session, be snoozeable, and use no generative AI. | Should |
| FR-ENG-007 | The web app shall be installable as a PWA and shall open an offline shell and the local workbook without a connection. | Should |
| FR-ENG-008 | Haptic feedback and sound effects shall be available, off by default. | Could |
| FR-ENG-009 | Engagement data shall be private to the student. Staff shall not see streaks as performance data, and engagement data shall never feed cohort health (FR-ANL-001). | Must |
| FR-ENG-010 | Devices without backdrop blur support, or with effects reduced, shall receive solid surfaces with equivalent contrast and no loss of function. | Must |

### 3.13 Live Studio: Dual-Mode (LIV)

The Studio works as a learning studio and as a presentation studio. A host can teach and run an exercise at the same moment: slides or prompts on one side, and the work a student is filling in projected on a companion screen. The Live Studio shares exercise content and slides only; it is not video or audio conferencing.

| ID | Requirement | Priority |
|---|---|---|
| FR-LIV-001 | A Live Session shall run in one of two modes, chosen by the host and switchable during the session: Learning mode (students work individually, host monitors) and Presentation mode (host steps through slides or materials, participants follow). | Must |
| FR-LIV-002 | A host (reviewer, course lead, administrator) shall create a Live Session for a cohort and module with title, time, mode, attached resources, and optional exercise. Students of that cohort shall join from My Studio in one tap. Joining requires sign-in and cohort membership. | Must |
| FR-LIV-003 | The system shall provide a Projection View: a read-only, full-screen companion view that mirrors in near real time the exercise surface (the workbook section or exercise pad) that the spotlighted participant is filling in. Typical delay shall be under 2 seconds. | Must |
| FR-LIV-004 | The host shall choose which participant is spotlighted on the Projection View, and may switch to slides, a blank screen, or an aggregate class summary. The Projection View shall show only the shared exercise surface, never other workbooks, comments, messages, notifications, email addresses, or engagement data. The participant shall be shown under an anonymous label. Their first name shall appear only if they agree to it when they tap Share. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO]** | Must |
| FR-LIV-005 | Sharing shall be opt-in per session. A student shall tap Share before any content leaves their device, shall see a clear "Being shown" indicator while spotlighted, and shall be able to pause or stop sharing instantly. Stopping shall remove the content from the Projection View immediately. | Must |
| FR-LIV-006 | A host shall publish an Exercise (prompt, optional data file, optional word target, optional time box). Students shall complete it in the workbook or exercise pad; the response shall be stored as normal workbook content and may be submitted as evidence. | Must |
| FR-LIV-007 | In Presentation mode the participants' companion screens shall follow the host's slide, with a "browse on my own" toggle and a one-tap return to the host's slide. | Should |
| FR-LIV-008 | The host console shall show a class roster with aggregate progress on the exercise (not started, writing, done) alongside the spotlight, so teaching and exercise happen together. Engagement data (streaks, rings) shall not appear. | Should |
| FR-LIV-009 | A session record shall keep attendance, resources used, and exercise outcomes. A snapshot of a spotlighted response shall be kept only with the agreement of the host and the student. Video or full-screen recording is not provided. | Should |
| FR-LIV-010 | Live features shall degrade gracefully: on a weak connection updates slow to every 5 to 10 seconds, and if the live channel fails the student's local-first writing and saving continue unaffected. | Must |
| FR-LIV-011 | Several Projection Views per session may be supported. (Co-editing of a shared exercise is Won't for this release, with FR-WBK-011; see OI-04.) (Amended in v1.3) | Could |
| FR-LIV-012 | A Projection View on a shared computer shall be openable with a short-lived, view-only code created by the host, without signing in as a user. The code shall be revocable and shall expire when the session ends. | Must |

### 3.14 Team Chat Space (CHT)

**Conditional requirements.** The team asked for a chat space inside the platform and asked the Live Studio engineers to advise on feasibility. These requirements are accepted in principle; the build starts only after the feasibility advice is recorded and the CTO approves it (FR-CHT-009, OI-06). Whenever chat is enabled, FR-CHT-004 and FR-CHT-008 apply in full.

| ID | Requirement | Priority |
|---|---|---|
| FR-CHT-001 | The platform shall provide a chat space with channels (cohort, course, staff-only, session) and direct messages between students of the same cohort, between a student and staff assigned to that student's cohort, and between staff. (Amended in v1.3) **[Provisional: awaiting CTO, with OI-06]** | Should |
| FR-CHT-002 | Messages shall support plain text with a safe Markdown subset, replies, mentions, and file attachments that follow the upload rules of FR-EVD-004 and FR-EVD-005. | Should |
| FR-CHT-003 | Messages shall arrive in near real time with unread counts and in-app notifications, with a polling fallback on weak connections. | Should |
| FR-CHT-004 | Users shall see and post only in channels they belong to. Staff-only channels shall be invisible to students and funders. Students shall not message anyone outside their cohort and the staff assigned to it. Enforcement shall be on the server and in the database. (Amended in v1.3) **[Provisional: awaiting CTO, with OI-06]** | Must |
| FR-CHT-005 | Any member shall be able to report a message. Course leads and administrators shall be able to hide a message; hidden messages are kept for audit, not shown. | Should |
| FR-CHT-006 | Message retention shall be defined and enforced: channel messages 12 months after the cohort ends; direct and staff-only messages 12 months from sending (to be approved under OI-03). A user's messages shall be included in data export and anonymised on erasure (FR-ADM-007). (Amended in v1.3) | Should |
| FR-CHT-007 | Each Live Session may have its own channel, created automatically and archived at the end. | Could |
| FR-CHT-008 | Notification preferences and Calm mode shall be respected, with per-channel mute. Read receipts are not shown in v1.x. | Must |
| FR-CHT-009 | Before chat is built, the Live Studio engineers shall record advice (ADR-009) on feasibility, capacity, moderation load, and cost. Nothing shall be built until the CTO approves it. The decision is due at the Phase 2 exit. If there is no approval by then, chat is deferred, with no effect on other requirements. (Amended in v1.3) | Must |

### 3.15 Staff Learning Space (SLS)

The Learning Space is a staff-only area where RCIL staff train themselves on the platform and on research skills. It carries the Learning Space icon (graduation cap) in the staff navigation.

| ID | Requirement | Priority |
|---|---|---|
| FR-SLS-001 | A Learning Space shall be available to reviewers, course leads, and administrators only. Students, funders, and the public shall receive "not found". | Must |
| FR-SLS-002 | The Learning Space shall hold tracks made of ordered lessons. A lesson may contain formatted text, files, slides, and links, and shall be tagged by skill (for example giving feedback, using the review queue, research ethics, R basics, data protection). | Must |
| FR-SLS-003 | Staff shall mark lessons complete and resume where they left off. A track may be optional or mandatory. Course leads and administrators shall see completion status of mandatory tracks only; optional self-study progress and knowledge-check scores shall be visible to the learner alone. | Must |
| FR-SLS-004 | Administrators and course leads shall create and edit tracks and lessons without developer involvement, using the same builder components as FR-ADM-001, with versioning. | Should |
| FR-SLS-005 | Tracks may contain short knowledge checks (multiple choice) with immediate feedback and an explanation. | Should |
| FR-SLS-006 | A practice sandbox shall let staff practise the review workflow on synthetic student work in a demo cohort. Sandbox data shall never appear in real queues, analytics, exports, or funder views. | Should |
| FR-SLS-007 | Learning Space data shall never feed turnaround, reviewer-load, or any performance metric (FR-ANL-004), and shall not be used to rank staff. | Must |
| FR-SLS-008 | Completion badges or certificates, private to the staff member, may be issued and exported. | Could |
| FR-SLS-009 | Live training for staff may use the Live Studio (FR-LIV) with a staff-only audience. | Could |

### 3.16 AI Readiness (AIR)

The team accepted the current scope on the resources and investment available now. These requirements make sure that registration, identity, data, and integration points do not block an AI feature later. **No AI feature is delivered in v1.x**, and nothing here commits AI cost.

| ID | Requirement | Priority |
|---|---|---|
| FR-AIR-001 | The system shall define one internal, provider-agnostic AI Gateway interface through which any future AI capability must be called. In v1.x it shall be disabled and shall return "AI is not enabled". | Must |
| FR-AIR-002 | Every AI capability shall have its own feature flag, per capability and per role. AI shall be off by default and shall be enabled only by an administrator under change control. | Must |
| FR-AIR-003 | Content shall be stored in structured, exportable, text-extractable form with stable IDs, outcome tags, and rubric criteria. Per-user and per-artifact AI-processing consent flags shall exist in the schema, default to off, and be honoured by the gateway. | Must |
| FR-AIR-004 | AI output, when it exists, shall be labelled as AI-generated and shall never set a Verified status, approve a publication, or make a staff decision. Verification remains a human staff decision. | Must |
| FR-AIR-005 | Audit event types, rate limits, and cost caps for AI requests shall be reserved now, so every future request records who asked, what scope of content was sent, which model, and for what purpose. | Must |
| FR-AIR-006 | The identity model shall support non-human service principals with scoped, revocable credentials, so a future AI agent can be registered and permission-limited without redesign. None shall exist in v1.x. | Should |
| FR-AIR-007 | Adding any AI feature shall require a change request (Appendix D of TDB-002) covering privacy review (OI-01), student consent, cost, and test impact. | Must |

## 4. External Interface Requirements

### 4.1 User Interfaces

- **UI-01** Two distinct portal shells (student and staff) sharing one design system.
- **UI-02** Light and dark themes.
- **UI-03** Keyboard-operable throughout, with visible focus states.
- **UI-04** The interface specification is held in PROMPT-003, Part 4, which decides visual design. TDB-002, Part 3 (Design System) is the design standard that supports it. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO]**
- **UI-05** Visual direction: friendly, energetic, polished, and futuristic, using glassmorphism, floating cards, soft glow, rounded corners, layered depth, and animated gradients. The interface shall feel hopeful, vibrant, motivating, immersive, and emotionally safe.
- **UI-06** Brand palette: Primary Blue #58CCFF, Secondary Blue #1CB0F6, Deep Accent Blue #1899D6, Growth Purple #7C3AED, Cyan Glow #22D3EE, Success Green #58CC77, Achievement Gold #FACC15, Dark Background #0F172A.
- **UI-07** Typography: Inter, with the SF Pro stack first on Apple devices; bold expressive headlines and large readable body text.
- **UI-08** The student portal opens in dark theme by default with a light theme available; the staff portal follows the system theme and shall not use celebratory effects.
- **UI-09** Text on bright brand fills shall use dark text to meet WCAG 2.2 AA contrast; contrast is verified automatically in the build pipeline.
- **UI-10** Every screen and form shall have one primary action. Other actions shall be secondary or ghost. The sign-in screen shall have exactly one primary action, "Sign in".
- **UI-11** Action labels shall say what happens ("Create my account", "Send reset link", "Verify outcome", "Submit for review", "Join live session"). Generic labels such as "Submit", "OK", and "Click here" shall not be used. (Amended in v1.3)
- **UI-12** Every control on a touch viewport shall have a hit area of at least 48 by 48 px, including icon buttons and navigation items, with at least 8 px between adjacent targets.
- **UI-13** Every interactive control shall define these states: Default; Hover (lighter fill and a soft glow); Pressed (darker, about 96 percent brightness, with a tactile press); Loading (inline spinner, control locked, label shows progress, width unchanged); Disabled (muted, no pointer cursor, cannot be activated, reason shown in text). A visible Focus state applies in all cases.
- **UI-14** Mobile navigation shall be a floating glass bar at the bottom of the screen with a raised centre action. Selecting an item gives a short spring "bounce", replaced by a simple cross-fade under reduced motion. Safe-area insets shall be respected.
- **UI-15** The UI 0.5 design approved by the product owner is the visual baseline. A deviation needs the product owner's sign-off. The reference files are kept in `docs/design/ui-0.5`. On 22 December 2026 Leandre approved the redesigned studio screens (30 screens) as UI 0.5, the look to build from. The images and source are in the project folder under design/studio-screens and go into `docs/design/ui-0.5` when the repository is set up. Where an approved screen and a written design rule differ on look, the approved screen wins. Names, numbers, and dates on the screens are examples, not requirements. The other 20 screens, among them the course page, live session list, student profile, course builder, Learning Space, Impact, public paper, and admin screens, were drawn the same day in the same style and are waiting for Leandre's review. Until then, TDB-002 Part 3.13 and PROMPT-003 Part 4 decide where they differ. Team Chat is not drawn, because it waits for ADR-009. (Amended in v1.3)

### 4.2 Software Interfaces

| Interface | Purpose |
|---|---|
| Transactional email service | Invitations, resets, notifications |
| Object storage (S3-compatible) | Uploaded artifacts and generated PDFs |
| Managed PostgreSQL | Primary data store |
| Malware scanner (ClamAV, self-hosted on a small paid worker) | Upload scanning; needed before real student uploads (FR-EVD-005) |
| Real-time channel (Server-Sent Events over HTTPS) | Live Studio, chat, and notification delivery |
| Document conversion service (paid phase) | PPTX to PDF for in-browser slide viewing |
| AI provider (none in v1.x) | Reserved behind the AI Gateway interface (FR-AIR-001) |
| Error and performance monitoring service | Operations |

### 4.3 Communication Interfaces

All traffic shall use HTTPS (TLS 1.2 or higher). The system shall expose a documented REST API versioned under `/api/v1`, used by the web client and available for future integrations.

## 5. Non-Functional Requirements

### 5.1 Performance

| ID | Requirement |
|---|---|
| NFR-PERF-001 | 95% of page loads shall complete in under 2.5 seconds on a 4G connection (Largest Contentful Paint). |
| NFR-PERF-002 | 95% of API reads shall respond in under 400 ms; writes in under 800 ms at expected load. |
| NFR-PERF-003 | Autosave shall not block typing; the editor shall stay responsive with documents up to 20,000 words. |
| NFR-PERF-004 | The initial JavaScript payload for the student dashboard shall not exceed 250 KB compressed. |
| NFR-PERF-005 | The platform shall support 200 concurrent users without degradation. |
| NFR-PERF-006 | In a Live Session of 60 participants, the Projection View shall update within 2 seconds at the 95th percentile, and a chat message shall reach its channel within 3 seconds at the 95th percentile. |

### 5.2 Security

| ID | Requirement |
|---|---|
| NFR-SEC-001 | Passwords shall be hashed with Argon2id or bcrypt (cost 12 or higher); never stored or logged in clear text. |
| NFR-SEC-002 | Access control shall be enforced on the server and in the database (RLS), never only in the interface. |
| NFR-SEC-003 | The system shall defend against the OWASP Top 10, including injection, XSS, CSRF, SSRF, and broken access control. |
| NFR-SEC-004 | All data shall be encrypted in transit and at rest. |
| NFR-SEC-005 | Secrets shall live only in environment configuration, never in source control. |
| NFR-SEC-006 | Rate limiting shall apply to authentication, upload, and public endpoints. Limits shall apply per account first. Limits per IP address shall allow at least 60 people plus staff to work behind one address. (Amended in v1.3) |
| NFR-SEC-007 | The platform shall pass an ASVS Level 2 self-assessment and an independent penetration test before the pilot, because the pilot uses real student data. (Amended in v1.3) **[Provisional: awaiting Leandre / CTO (cost)]** |
| NFR-SEC-008 | Uploaded files shall be served from a separate origin or with signed, expiring URLs. |
| NFR-SEC-009 | Live and chat subscriptions shall be authorised on connection and on every event; removal from a cohort or channel shall end the subscription within 60 seconds. Projection codes shall be unguessable, stored hashed, view-only, and revocable. |

### 5.3 Reliability and Availability

| ID | Requirement |
|---|---|
| NFR-REL-001 | Target availability: 99.5% monthly in the free-tier phase, measured inside the 06:00 to 20:00 CAT keep-alive window; 99.9% at all hours after migration to paid tiers. (Amended in v1.3) |
| NFR-REL-002 | Automated database backups shall run every night and be retained for 30 days, from the first day real data is stored; restoration tested monthly. (Amended in v1.3) |
| NFR-REL-003 | Recovery Point Objective at most 24 hours from the first day real data is stored, and 1 hour once the database is on a paid plan with continuous backup. Recovery Time Objective 4 hours. Test data has no Recovery Point Objective because it can be seeded again. (Amended in v1.3) |
| NFR-REL-004 | No student work shall be lost on connection failure; unsynced edits are preserved locally and reconciled. |
| NFR-REL-005 | Free-tier host sleep or cold start shall be handled with a visible loading state and a scheduled keep-alive, and shall not cause data loss. |
| NFR-REL-006 | A failure of live, chat, or the AI seam shall never block writing, saving, uploading, or review. |

### 5.4 Usability and Accessibility

| ID | Requirement |
|---|---|
| NFR-USE-001 | The system shall conform to WCAG 2.2 Level AA. |
| NFR-USE-002 | A new student shall be able to complete first sign-in, open the workbook, and upload evidence within 10 minutes without training. |
| NFR-USE-003 | Status shall never be conveyed by colour alone; every status has a label and icon. |
| NFR-USE-004 | The interface shall be fully usable on a 360 px wide phone screen. |
| NFR-USE-005 | Touch targets shall be at least 48 px on the student portal and on every touch viewport, and at least 44 px for pointer input on the staff portal. (Amended in v1.2; see UI-12.) |
| NFR-USE-006 | Visual effects shall degrade gracefully: reduced-motion, Reduce effects, Data-saver, and devices without backdrop blur shall get solid surfaces and no ambient animation, with no loss of function. |
| NFR-USE-007 | The interaction states of UI-13, the single-primary-action rule of UI-10, and the 48 px target size of UI-12 shall be verified by automated component tests and visual checks. |

### 5.5 Maintainability and Portability

| ID | Requirement |
|---|---|
| NFR-MNT-001 | Automated test coverage of at least 80% on business logic and 100% of critical paths (auth, access control, review, publish). |
| NFR-MNT-002 | All schema changes shall be delivered as versioned, reversible migrations. |
| NFR-MNT-003 | The system shall run from a single containerised build, deployable to any container host. |
| NFR-MNT-004 | Public API and database shall be documented; the build shall pass lint, type, and security checks on every commit. |

### 5.6 Compliance and Privacy

| ID | Requirement |
|---|---|
| NFR-CMP-001 | The system shall collect only the personal data needed to run training, with a published privacy notice shown at first sign-in. |
| NFR-CMP-002 | Data retention periods shall be defined and enforced (6.2); erasure requests shall be handled within 30 days. The audit log, which holds IDs only, and backups up to 30 days old are exempt from immediate erasure. (Amended in v1.3) **[Provisional: awaiting CTO with legal counsel]** |
| NFR-CMP-003 | Student consent shall be recorded before any work is made public, for each paper, for each artifact shown on a portfolio, and for keeping an anonymised copy after erasure. (Amended in v1.3) |
| NFR-CMP-004 | Geolocation in field photos shall be stored only when the student opts in. |
| NFR-CMP-005 | Live sharing shall require student consent per session, and showing a first name on the Projection View shall need its own agreement; chat retention shall be defined and enforced; AI-processing consent shall be recorded per user before any future AI use; Learning Space records shall not be used for performance evaluation. (Amended in v1.3) |
| NFR-CMP-006 | No real personal data shall be stored on the platform until legal counsel has confirmed the hosting location and any registration needed under Law No. 058/2021 (OI-01). (Added in v1.3) **[Provisional: awaiting CTO with legal counsel]** |

### 5.7 Scalability

| ID | Requirement |
|---|---|
| NFR-SCL-001 | The system shall scale vertically and horizontally without code change, by configuration of instance size and count. |
| NFR-SCL-002 | Background work (PDF generation, malware scan, email) shall run in a job queue, separate from the web request path. |
| NFR-SCL-003 | Live Studio and chat shall support at least 60 simultaneous Live Session participants and 100 chat users on the free-tier configuration, including when all of them share one IP address (NFR-SEC-006), and shall scale by configuration (shared message bus when more than one API instance runs). (Amended in v1.3) |

## 6. Data Requirements

### 6.1 Core Entities

User, Role, Cohort, StaffCohort, Enrollment, Course, CourseVersion, Module, Outcome, Rubric, Workbook, WorkbookSection, WorkbookVersion, Artifact, ArtifactVersion, EvidenceLink, Review, Comment, MilestoneProgress, Publication, Portfolio, PortfolioItem, Notification, AuditLog, AuditIp, ExportJob, ReportRelease, Setting, LiveSession, LiveParticipant, Exercise, TeachingResource, ProjectionToken, Channel, ChannelMember, Message, LearningTrack, Lesson, LessonProgress, QuizAttempt, AiConsent, ServicePrincipal.

The full schema, relationships, and indexing strategy are in TDB-002, Part 4.

### 6.2 Retention

This table is to be approved by RCIL leadership before Phase 3 (OI-03).

| Data | Retention |
|---|---|
| Active student work | Programme duration plus 3 years |
| Workbook versions | Every version for 30 days, then one snapshot per day; submitted, verified, and published versions are never pruned |
| Audit logs | 7 years, append-only; IDs only, no names, email addresses, or IP addresses **[Provisional: awaiting CTO with legal counsel]** |
| IP addresses linked to audit entries | Held in a separate table; deleted when the user is erased. A maximum period is to be set by the CTO with legal counsel **[Provisional: awaiting CTO with legal counsel]** |
| Deleted-account data | Erased or anonymised within 30 days of valid request, except audit entries (IDs only) and backups up to 30 days old |
| Backups | Every night, 30 days rolling, from the first day real data is stored |
| Published papers and portfolios | Until the student revokes them or the account is erased. On erasure they are taken offline and deleted, unless the student chose an anonymised copy when publishing (FR-PUB-009) **[Provisional: awaiting CTO with legal counsel]** |
| Chat messages in cohort, course, and session channels | 12 months after the cohort ends; anonymised on erasure |
| Direct and staff-only chat messages | 12 months from sending; anonymised on erasure |
| Live session records | Programme duration plus 3 years; no recordings are made |
| Staff Learning Space records | While the staff account is active plus 1 year; knowledge-check scores private to the learner |
| Ephemeral live content | Held only while the session runs and deleted when it ends |

## 7. Release Plan and Acceptance

| Phase | Content | Exit criteria |
|---|---|---|
| 0. Foundation | Repository, CI/CD, design system (including the UI 0.5 interaction standard), auth, RBAC, database, AI seam (disabled), invitation and password emails | All AUTH and AIR Must items pass; the invitation and password part of FR-NTF-001 passes; pipeline green |
| 1. Student Core | Dashboard, workbook, evidence board (including teaching resources and presentation files), courses, engagement features, bottom navigation | All STU, WBK, EVD, CRS, and ENG Must items pass, except FR-STU-006, FR-WBK-009, and FR-EVD-012, which are checked at the Phase 2 exit |
| 2. Staff Core | Review queue, feedback, milestones, SLA, notifications, Live Studio and Projection View | All REV, FDB, MIL, NTF, and LIV Must items pass; FR-STU-006, FR-WBK-009, and FR-EVD-012 pass; the Team Chat decision is recorded (ADR-009) |
| 3. Insight and Admin | Analytics, course builder, administration, Staff Learning Space, Team Chat (only if approved at the Phase 2 exit) | All ANL, ADM, SLS Must items pass; CHT Must items pass if chat was approved |
| 4. Publishing | Promote pipeline, portfolio, exports | All PUB Must items pass |
| 5. Hardening and Pilot | Security test, load test, accessibility audit, penetration test, move to paid hosting, pilot cohort in production | Before the pilot: hosting location confirmed by counsel, API and database on paid plans, malware scanner and nightly backups running, penetration test findings closed. To finish: no open critical or high defects; pilot sign-off **[Provisional: awaiting Leandre / CTO (cost)]** |

**Acceptance rule:** a requirement is accepted only when it has a passing automated test or a signed manual test record, and the behaviour is demonstrated in the staging environment. Staging holds test data only. The pilot runs in production.

**v1.2 delivery:** the UI 0.5 interaction standard and the AI seam ship in Phase 0; teaching-resource upload and slide viewing in Phase 1; the Live Studio in Phase 2 (the venue is tested before the build starts, and a rehearsal in a real venue is part of the exit); the Staff Learning Space and, if approved at the Phase 2 exit, Team Chat in Phase 3.

**ENG delivery:** the writing ring, constellation, achievements, celebrations, and the effects settings ship in Phase 1 with the student dashboard; the Pulse feed ships in Phase 2; all ENG Must items are part of the Phase 1 exit criteria. Two celebration checks (FR-ENG-003) wait for the feature that triggers them: verification and milestone completion are tested in Phase 2, and first publication in Phase 4.

## 8. Traceability and Open Items

### 8.1 Traceability

Each requirement ID is mapped to a user story, a design element, an API endpoint, and one or more test cases in the Requirements Traceability Matrix (TDB-002, Part 9). No code is merged without a requirement reference in the pull request.

### 8.2 Open Issues

| # | Issue | Owner | Needed by | Position in v1.3 |
|---|---|---|---|---|
| OI-01 | Confirm legal obligations under Rwanda's data protection law and data-location expectations | CTO with legal counsel | Before the Phase 0 region choice is made final, and in any case before real data | Open. No real personal data is used until counsel confirms the hosting location and any registration (NFR-CMP-006). A non-authoritative summary by DLA Piper reads Law No. 058/2021 as allowing storage outside Rwanda only with a valid registration certificate; counsel must confirm. **[Provisional: awaiting CTO with legal counsel]** |
| OI-02 | Confirm the cohort-health classification rules (what makes a student "At Risk") | CTO with course leads | Phase 3 | The defaults in TDB-002 Part 2.4 are adopted. Evidence uploads count as activity; streaks are never used. Review with course leads after the pilot. |
| OI-03 | Confirm retention periods with RCIL leadership | CTO | Phase 3 | Open. The table in 6.2 is ready for approval. |
| OI-04 | Confirm whether co-editing (FR-WBK-011) is wanted in v1.0 | CTO | Phase 1 | Not in v1.0. |
| OI-05 | Decide on the SSO provider (FR-AUTH-010) | CTO | Phase 2 | Not in v1.0. |
| OI-06 | Obtain the Live Studio engineers' advice on Team Chat: feasibility, capacity, moderation, cost (ADR-009) | CTO with engineers | Phase 2 exit | Open. Nothing is built before approval. Without approval by the Phase 2 exit, chat is deferred. If approved, cohort and staff channels come first and direct messages later. |
| OI-07 | Record the future AI direction: provider options, data handling, consent, cost (no commitment in v1.x) | CTO | Before any AI change request | No AI provider is chosen. Recorded in `docs/decisions.md`. |
| OI-08 | Name the owners and first tracks of the Staff Learning Space, and which tracks are mandatory | Course leads | Phase 3 | Three starter tracks: "Giving feedback that helps" (owner: ____________), "Using the review queue" (owner: ____________), and "Protecting student data" (owner: ____________). Only "Protecting student data" is mandatory. |
| OI-09 | Confirm venue and bandwidth assumptions for Live Sessions (class size, projector, connection) | CTO with course leads | Phase 2, before the build starts | Plan for 60 people and one projector. Shared writing needs about 0.5 Mbit/s each way at the 64 KB per second cap, plus slides. The venue is tested before the Phase 2 build. Slides are also available as an offline PDF. |
| OI-10 | Attach the UI 0.5 reference files to `docs/design/ui-0.5` and confirm them as the visual baseline (UI-15) | Product owner: ____________ (name to be filled in) | Phase 0 | Look approved by Leandre on 22 December 2026 (UI-15). Still open: the product owner's name, and Leandre's review of the 20 screens drawn afterwards. |

*End of RCIL-LS-SRS-001. Prepared by Izere Shema Leandre, Chief Technology Officer, RCIL.*
