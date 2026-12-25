# Technical Design Blueprint & Build Prompts

RCIL Learning Studio: Architecture, Design System, Data, Security, Testing, Operations

**Document ID:** RCIL-LS-TDB-002 **Version:** 1.3 (reconciled with the SRS and the build prompt) **Date:** 22 December 2026 **Classification:** Internal, Confidential **Author:** Izere Shema Leandre, Chief Technology Officer, RCIL **Companion document:** RCIL-LS-SRS-001 (Software Requirements Specification, v1.3)

## How to Read This Document

The SRS says *what* the Studio must do. This blueprint says *how* it will be built, hosted, secured, tested, and operated. It is written so that an engineer, or an AI coding agent working under an engineer's review, can build the platform from an empty repository to a live production system without having to guess.

| Part | Contents |
|---|---|
| 1 | Architecture and technology stack |
| 2 | System design: modules, flows, conventions |
| 3 | Design system: colour, type, motion, components, screens |
| 4 | Database design and migrations |
| 5 | Security design |
| 6 | Testing strategy |
| 7 | Hosting, environments, CI/CD, free-to-paid migration, operations |
| 8 | API specification overview |
| 9 | Requirements traceability matrix |
| 10 | Master AI build prompt |
| 11 | Phase prompts (0 to 5) |
| 12 | Appendices: Definition of Done, release checklist, risk register |

### Revision History

| Version | Date | Author | Summary |
|---|---|---|---|
| 1.0 | 16 Dec 2026 | I. S. Leandre | First complete issue |
| 1.1 | 16 Dec 2026 | I. S. Leandre | Design system rewritten (Studio Glow direction, brand palette, glass and motion system, engagement features); engagement data and module added; Master Build Prompt v2.0 issued as RCIL-LS-PROMPT-003 |
| 1.2 | 20 Dec 2026 | I. S. Leandre | Team and product-owner feedback incorporated. New: Live Studio with dual mode and companion Projection View (flow E, module live); teaching-resource upload and slide viewing; Team Chat design with feasibility gate (flow F, ADR-009); staff-only Learning Space (flow G); AI Gateway seam, disabled (flow H, ADR-010); UI 0.5 interaction standard and navigation (Part 3.13); new tables, endpoints, journeys J16 to J23, risks R16 to R21, go-live items. Master Build Prompt v2.1 issued as RCIL-LS-PROMPT-003. |
| 1.3 | 22 Dec 2026 | Leandre, edited by Claude | Reconciled with SRS-001 v1.3 and PROMPT-003 v2.2 after the review of 22 Dec 2026. Staff access through `staff_cohorts` and assigned reviews; milestone on outcomes; portfolios with consented artifacts; report releases; audit IP addresses in a deletable table; verified versions kept while a new one is reviewed; VirusTotal removed and ClamAV required before real uploads; storage origin added to the CSP; rate limits sized for a shared IP address; pilot in production on paid plans; nightly backups from the first real data; phase scopes and exit criteria matched to the SRS; journeys J24 to J30; go-live items 25 to 28. Choices still waiting for their owner are marked **[Provisional: awaiting ...]** and listed in `docs/DECISIONS-PENDING.md`. |

## Part 1. Architecture and Technology Stack

### 1.1 Architecture Principles

1. **Modular monolith first.** One deployable API with strict internal module boundaries. Microservices solve problems we do not have. If a module ever needs to leave, the boundary is already clean.
2. **Boring, proven technology.** Every dependency must have a large community, active maintenance, and a clear exit path.
3. **Security is a default, not a feature.** Deny by default at the API and again at the database.
4. **Configuration, not code, separates free from paid.** Moving from free tiers to subscriptions must be an environment change plus a data move, never a rewrite.
5. **Field-ready.** Our students work on poor connections. Saving locally and syncing later is a core behaviour, not an extra.
6. **Observable.** If we cannot see it, we cannot run it. Logs, metrics, traces, and alerts exist from Phase 0.
7. **One source of truth.** Shared validation schemas and types live in one package and are used by both the web client and the API.

### 1.2 Component Map

| Layer | Choice | Free phase (testing) | Paid phase (after testing) |
|---|---|---|---|
| Web client | Next.js 15 (App Router), React 19, TypeScript strict | Vercel Hobby | Vercel Pro |
| API | Node.js 22, NestJS (modular monolith), REST | Render free web service | Render Starter or higher, always on |
| Background jobs | pg-boss (job queue stored in PostgreSQL) | Runs inside the API process | Separate Render background worker, which also runs the malware scanner (needed before real student uploads) |
| Database | PostgreSQL 16 | Neon free (see note) | Neon paid, or Render Postgres paid |
| File storage | S3-compatible object storage | Cloudflare R2 free allowance | R2 paid, same code |
| Email | Transactional email API | Resend free plan | Resend paid |
| Cache and rate limits | PostgreSQL tables plus in-memory LRU | None extra | Managed Redis (Upstash or Render) |
| Monitoring | Sentry (errors), structured JSON logs, uptime pings | Sentry free, UptimeRobot free | Sentry Team, Better Stack |
| DNS and edge | Cloudflare | Free plan | Free or Pro |
| Real-time (live sessions, chat) | Server-Sent Events down, REST up; in-process fan-out | Same, one API instance | Shared message bus (PostgreSQL LISTEN/NOTIFY, then Redis) when more than one API instance runs |
| Slide conversion | PDF viewed in browser; PPTX offered as download (staff may upload a PDF export) | Not used | Background conversion worker (headless LibreOffice) turns PPTX into PDF |
| AI Gateway | Interface and disabled adapter only; no provider, no cost | Same | Provider adapter added later through change control (ADR-010) |

**Database note.** Render's free PostgreSQL instance expires after a short period (about 30 days at the time of writing), so it is not suitable even for testing. Neon or Supabase free Postgres is the safer choice for the free phase. All free-tier quotas change often: **verify current limits on each vendor's pricing page before Phase 0 begins and record them in the repository under `docs/vendor-limits.md`.**

### 1.3 Technology Decisions

| Concern | Decision | Reason |
|---|---|---|
| Language | TypeScript everywhere, strict: true | One language, shared types, fewer integration bugs |
| Monorepo | pnpm workspaces + Turborepo | Shared packages, cached builds |
| Web styling | Tailwind CSS 4 with design tokens as CSS variables; Radix UI primitives; shadcn-style owned components | Accessible primitives, no lock-in, full control of look |
| Motion | Motion (Framer Motion) for component transitions; CSS for micro-interactions | Respects reduced-motion settings |
| Data fetching | TanStack Query | Caching, retries, optimistic updates, offline support |
| Forms and validation | React Hook Form + Zod; the same Zod schemas validate on the API | Single source of truth |
| Editor | TipTap (ProseMirror) with Markdown input/output; Yjs reserved for later co-editing | Mature, extensible, sanitisable |
| Offline drafts | IndexedDB (via idb) holds unsynced edits; sync queue with retry | NFR-REL-004 |
| Database access | Kysely (typed SQL) with generated types | SQL stays visible and RLS-friendly |
| Migrations | node-pg-migrate (plain SQL, up and down) | Reversible migrations per NFR-MNT-002 |
| Auth | In-house session auth: Argon2id, HttpOnly cookies, TOTP (otplib) | Full control; no per-user vendor fees |
| Real-time | Server-Sent Events for notifications and sync status | Simpler than WebSockets, works through proxies |
| PDF | Phase 4: @react-pdf/renderer (no browser needed). Later: headless Chromium in a worker if print-quality layouts demand it | Free-tier memory limits |
| File scanning | Content validation always (magic bytes for binary types, UTF-8 text checks for text types). The free phase accepts test data only. ClamAV on a small paid worker is required before any real student upload. **[Provisional: awaiting Leandre / CTO (cost)]** | ClamAV needs more RAM than free tiers give; student files are never sent to a public scanning service |
| API docs | OpenAPI 3.1 generated from code | Always in sync |
| Containers | Docker, multi-stage, non-root user | Portable (NFR-MNT-003) |
| Live and chat transport | One Server-Sent Events stream per user, carrying typed events (notification, chat, live); client-to-server traffic over REST. No WebSockets in v1.x | Fewest connections on free tiers; same proxy and cookie behaviour as the rest of the API (ADR-008) |
| Slide viewing | Self-hosted pdf.js, pages rendered on demand; PDF is the viewing format | No third-party viewer; no macro execution |
| AI seam | AiGateway interface in `apps/api/src/ai` with a DisabledAdapter as the only adapter | Future AI is a new adapter, not a rewrite (ADR-010) |
| Interaction states | Component tokens for hover, pressed, loading, disabled, focus defined once in `packages/ui` | One implementation of UI-13 for every control |

**Added in v1.1 for the Studio Glow design:** Lucide for icons; canvas-confetti for celebration bursts; @fontsource-variable/inter and @fontsource/jetbrains-mono for self-hosted type; a service worker (PWA) for the offline shell; Lottie only for files under 30 KB. Effects fall back to solid surfaces where backdrop-filter is unsupported or Data-saver is on.

**Added in v1.2:** pdfjs-dist (self-hosted worker) for slide viewing; no new runtime services. Chat and live traffic reuse the existing API, database, and storage. Everything added in v1.2 is behind feature flags (`LIVE_ENABLED`, `CHAT_ENABLED`, `AI_ENABLED`) so it can be switched off per environment. Chat is the exception to "built but off": nothing is built for it until ADR-009 is Accepted, so until then `CHAT_ENABLED` stays false and has nothing behind it.

### 1.4 Repository Layout

```
rcil-learning-studio/
  apps/
    web/            Next.js client (student + staff portals)
    api/            NestJS API, job handlers, SSE
  packages/
    shared/         Zod schemas, enums, types, constants
    ui/             Design system components and tokens
    config/         ESLint, TSConfig, Tailwind preset
  db/
    migrations/     Versioned SQL, up and down
    seeds/          Dev and demo data
  docs/             SRS, TDB, ADRs, runbooks, vendor limits,
                    design/ui-0.5 (reference files)
  e2e/              Playwright suites
  load/             k6 scripts
  .github/workflows CI and CD
  docker/           Dockerfiles, compose for local
```

### 1.5 How a Request Travels

1. The browser requests a page from Vercel. Next.js renders the shell and streams data-dependent parts.
2. The browser calls `/api/v1/`... on the **same origin**. Vercel rewrites these paths to the Render API. Using one origin avoids third-party cookie problems and removes the need for open CORS.
3. The API validates the session cookie, loads the user and roles, and checks the CSRF token on state-changing calls.
4. The API opens a database transaction and sets the user's identity on it (SET LOCAL `app.user_id`, app.roles ). Row-Level Security policies then apply to every query in that transaction.
5. The handler validates input against the shared Zod schema, runs business logic, writes an audit event if required, and returns a typed response.
6. Long work (PDF generation, scans, email) becomes a job. The client receives a job reference and listens for completion over SSE.

## Part 2. System Design

### 2.1 API Modules

Each module owns its tables, services, and controllers. Modules talk through service interfaces, never through each other's tables.

| Module | Owns | SRS group |
|---|---|---|
| identity | users, sessions, mfa, invitations, roles | AUTH |
| courses | courses, versions, modules, outcomes (each with its milestone), rubrics, prerequisites | CRS, ADM |
| enrollment | cohorts, `staff_cohorts`, enrollments, milestone progress | MIL, STU |
| workbook | workbooks, sections, versions, writing sessions | WBK |
| evidence | artifacts, versions, evidence links, uploads, `teaching_resources` | EVD |
| review | review items, assignments, decisions, SLA clocks | REV |
| feedback | comments, threads, revision prompts, peer reviews | FDB |
| analytics | read models, cohort health, turnaround | ANL |
| publishing | publications, portfolios, `portfolio_items`, share links, exports, `report_releases` | PUB |
| notifications | notifications, preferences, email outbox | NTF |
| audit | append-only audit log, `audit_ip` | ADM |
| platform | settings, health, jobs | NFR |
| live | `live_sessions`, `live_participants`, exercises, `exercise_responses`, `projection_tokens`, session records | LIV |
| chat | channels, `channel_members`, messages, `message_reports` | CHT |
| learning | `learning_tracks`, lessons, `quiz_items`, `lesson_progress`, `quiz_attempts`, sandbox cohort | SLS |
| ai | `ai_consents`, `service_principals`, AiGateway interface and flags (disabled) | AIR |

**Added in v1.1:** an engagement module owns `engagement_weeks`, achievements, and `user_prefs` (Calm mode, Reduce effects, Data-saver, Pulse opt-in, sound, haptics) and serves GET `/me/engagement`. It maps to the new SRS group ENG. Engagement data is private to the student and is never read by analytics for cohort health.

**Added in v1.2:** four modules. live runs sessions and relays ephemeral exercise state; chat holds channels and messages; learning holds the staff-only tracks; ai holds the disabled gateway and consent flags. live and chat depend on identity and enrollment through service interfaces only. The chat module is not built unless ADR-009 is Accepted. learning data is never read by analytics.

### 2.2 Core Flows

#### A. Writing and autosave

1. The editor holds the document in memory and writes every change to IndexedDB immediately.
2. After 3 seconds of idle time, or every 5 seconds during continuous typing, the client sends a patch with the last known server revision number.
3. The server compares revisions. If they match, it stores the new content, increments the revision, updates word counts, and returns the new revision.
4. If they do not match (the student edited on two devices), the server returns a conflict. The client shows a merge dialog with both versions and never discards either.
5. Every 10th save, or after 2 minutes of activity, the server snapshots a version for history. Retention follows 4.7: versions that were submitted, verified, or published are never pruned.
6. Writing pace: the client sends heartbeat events while keys are pressed. Active time only counts if heartbeats are no more than 5 minutes apart.

#### B. Evidence upload

1. The client asks the API for an upload slot, sending file name, size, type, and the target outcome IDs.
2. The API validates type and size, creates an artifact in state uploading, and returns a short-lived signed URL for direct upload to object storage.
3. The client uploads straight to storage with a progress bar. It then confirms to the API.
4. A job validates the content (5.5) and size, scans the file, and moves the artifact to draft (or quarantined with a reason).
5. The student submits the artifact for review. This creates a `review_item` and starts the SLA clock (see 7.6).

#### C. Review and verification

1. The review item appears in the queue grouped by course and module, with an assignee if one was set.
2. The reviewer opens the split view: artifact or workbook on the left, decision panel on the right.
3. One of three actions runs in a single transaction: *Verify* (artifact becomes verified, outcome coverage updates, milestone checked), *Request revision* (status `revision_needed`, a mandatory prompt is stored), or *Leave feedback* (comment only, status unchanged). The reviewer must be assigned to the student's cohort or to this item; an administrator may also decide, with an audit entry.
4. The first staff response stamps `first_response_at`, closing the SLA clock for turnaround reporting.
5. Notifications go to the student; an audit event is written.

#### D. Promote to Complete Research Paper

1. The button enables only when every required outcome in the course is verified (FR-PUB-001).
2. The student picks the sections and artifacts to include and previews the compiled paper.
3. A job renders HTML and PDF, stores them, and creates a publication in state `pending_approval`.
4. A course lead or an administrator approves; a reviewer cannot. The student then records consent, chooses visibility (private, link only, or portfolio), and answers whether an anonymised copy may stay online if the account is later erased (default no).
5. The portfolio page opens through a random link that the student can revoke. It lists papers with portfolio visibility by default, and a verified artifact only when the student has agreed to show it. **[Provisional: awaiting Leandre / CTO]** It serves only the allow-listed fields (FR-PUB-005).

#### E. Live session and Projection View (new in v1.2)

1. A host (reviewer, course lead, admin) creates a session for a cohort and module: title, time, mode (learning or presentation), resources, optional exercise. Status is scheduled.
2. The host starts it (live). Cohort students see a "Join live session" card on Home and in the header. Joining opens the participant view; the event stream authorises membership at connect time and again for every event.
3. **Nothing leaves a student's device until the student taps Share.** Sharing is per session and is recorded as `share_consent_at`. On the same screen the student may tick "Show my first name"; it is off by default and stored as `show_name`. **[Provisional: awaiting Leandre / CTO]** The student can pause at any moment; pausing tells the server to drop frames at once.
4. The host spotlights one participant on the Projection View. The server tells that participant's client to start sending state; **only the spotlighted participant streams**, so load stays constant however large the class is. The client sends the exercise surface only (the section text or exercise pad, at most 64 KB) as small updates, at most once per second, with the last known sequence number.
5. The server fans the latest frame out to Projection View subscribers over the event stream. Frames live in memory only (last frame per session), never in the database or logs. Non-spotlighted students may send a low-resolution progress signal (not started, writing, done) every 10 seconds for the host's roster.
6. The Projection View is opened by the host's own sign-in, or on a shared computer with a short-lived view-only code (projection token, 128 bits, stored hashed, expires at session end, revocable). It receives the projection stream only, with an anonymous label unless `show_name` is true: no comments, no messages, no email addresses, no engagement data.
7. Presentation mode: the host moves through slides (PDF pages); the server broadcasts the slide index; participants follow, or browse on their own and return with one tap.
8. If the stream drops, clients fall back to polling every 5 to 10 seconds. A failure of the live channel never blocks writing or saving: the editor stays local-first (NFR-REL-006).
9. When the host ends the session, ephemeral frames are deleted, projection tokens revoked, the session record (attendance, resources, exercise outcomes) is kept, and a snapshot of a response is stored only if host and student both agree.

#### F. Team Chat (new in v1.2, subject to ADR-009)

1. Channels are created by the system (cohort, course, session) or by staff (staff-only). Direct messages are allowed between students of the same cohort, between a student and staff assigned to that cohort in `staff_cohorts`, and between staff. **[Provisional: awaiting CTO, with OI-06]** The server checks this when the channel is created and again when a cohort assignment changes. After that, membership is the only access rule; RLS enforces it.
2. A message is sent by REST (maximum 4,000 characters, 30 messages per minute per user), stored, and pushed to online members over the user's single event stream. PostgreSQL LISTEN/NOTIFY carries it between API instances when there is more than one.
3. Bodies are plain text with a small Markdown subset, sanitised on write and on render. Link previews are not fetched (no server-side fetching of user URLs). Attachments use the normal upload slot with context set to chat, with the same type checks and scanning.
4. Unread counts come from `last_read_at` per member. Mute and Calm mode suppress notifications and badges.
5. Reporting and moderation: any member reports; course leads and admins hide a message (kept for audit, not shown). A retention job deletes or anonymises messages after the configured period: 12 months after the cohort ends for channels, 12 months from sending for direct and staff-only messages (OI-03).
6. **Feasibility gate.** Before the build starts, the Live Studio engineers record advice in ADR-009: expected message volume, connection count on the free tier, moderation load, and cost. Nothing is built until the CTO marks ADR-009 Accepted. The decision is due at the Phase 2 exit. If there is none by then, chat is deferred. If accepted, cohort and staff channels come first and direct messages later.

#### G. Staff Learning Space (new in v1.2)

1. Tracks contain ordered lessons (rich text, files, slides, links, optional knowledge checks) and are authored with the same builder components as courses, with draft, published, and retired versions.
2. Access is by role only (reviewer, course lead, admin). Students and funders receive 404 at route, service, and database level.
3. Progress is written per lesson. Knowledge-check answers are scored on the server and shown to the learner only. Mandatory tracks expose completion status (done or not) to course leads and admins through one aggregate view; scores and optional progress are never exposed.
4. The practice sandbox is a cohort flagged `is_sandbox` with synthetic students and work. It exists in every environment, including production. Every queue, analytics query, nightly health job, export, and funder view excludes sandbox rows by a single shared filter that is covered by a test.
5. Staff Learning data is never joined to turnaround or reviewer-load reporting.

#### H. AI Gateway seam (new in v1.2, no AI delivered)

1. All future AI calls go through one interface: isEnabled(capability, actor) and invoke(request). The only adapter in v1.x is DisabledAdapter, which returns `AI_DISABLED`. No outbound AI traffic is possible: the egress allow-list contains no AI host (tested in J23).
2. Gates, in order: global flag ai.enabled; per-capability flag; role allowed for the capability; the user's `ai_opt_in` and, where content is an artifact, its `ai_processing_allowed`. All default to off.
3. Data minimisation: only the content the user chose to send, with identifiers removed. Every request would write an audit event (ai.request: actor, capability, scope, model, purpose) and counts against a rate limit and a cost cap.
4. AI output is stored with `authored_by` set to ai or `ai_assisted` and is labelled in the interface. `permissions.ts` defines no permission that lets an AI principal create a review decision, verify an outcome, approve a publication, or message students directly.
5. A service principal (non-human identity with scoped, revocable credentials) is modelled in the schema but none is created and no endpoint issues one in v1.x.
6. Adding a provider is a change request (Appendix D): privacy review, student consent, cost, and test impact; then a new adapter and an ADR.

### 2.3 API Conventions

- REST over JSON, versioned at `/api/v1`. Resource names are plural nouns. IDs are UUIDv7 (time-sortable).
- Pagination is cursor-based (?cursor=&limit= ); default 25, maximum 100.
- Every list endpoint supports explicit filters and sorts; unknown parameters return 400.
- Errors use RFC 9457 problem details: type, title, status, detail, code, traceId. Clients branch on code, never on text.
- Writes that can be retried safely accept an Idempotency-Key header.
- Timestamps are UTC ISO 8601. Display converts to Africa/Kigali (CAT) in the client.
- Every response carries a traceId that appears in logs, so any bug report can be followed end to end.
- **Event streams.** Each user has one stream at `/notifications/stream` carrying typed events in a fixed envelope: type, id, ts, data. Types include notification, chat.message, live.state, live.spotlight, live.slide, and live.status. Clients reconnect with Last-Event-ID and fall back to polling when streaming is blocked.

### 2.4 Cohort Health Rules (default, configurable)

These defaults are adopted for OI-02 and are reviewed with course leads after the pilot. "Activity" means writing or uploading evidence. Streaks and other engagement data are never used.

| Class | Rule |
|---|---|
| At Risk | Any one: no activity (writing or evidence upload) for 14 days; two or more Revision Needed items older than 7 days; behind the milestone schedule by more than 2 weeks |
| Needs Conversation | Any one: no activity (writing or evidence upload) for 7 days; one Revision Needed item older than 7 days; behind schedule by 1 to 2 weeks |
| On Track | None of the above |

The nightly job stores each student's class and the reason, so staff see *why* a student was flagged.

### 2.5 Architecture Decision Records (summary)

| ADR | Decision | Status |
|---|---|---|
| 001 | Modular monolith rather than microservices | Accepted |
| 002 | Cookie sessions rather than JWT in browser storage | Accepted |
| 003 | RLS enforced in PostgreSQL as a second line of defence | Accepted |
| 004 | Same-origin API through Vercel rewrites | Accepted |
| 005 | Postgres-backed job queue to avoid Redis cost in the free phase | Accepted |
| 006 | Plain-SQL reversible migrations over ORM-generated migrations | Accepted |
| 007 | Direct-to-storage signed uploads | Accepted |
| 008 | Live Studio uses Server-Sent Events plus REST, ephemeral state in memory, only the spotlighted participant streams | Accepted |
| 009 | Team Chat scope, capacity, and moderation (pending the Live Studio engineers' feasibility advice; decision due at the Phase 2 exit, otherwise deferred) | Proposed |
| 010 | AI Gateway seam with a disabled adapter; no AI feature in v1.x | Accepted |
| 011 | Staff Learning Space reuses the course builder; sandbox cohort excluded by one shared filter | Accepted |
| 012 | UI 0.5 interaction-state and navigation standard defined once in `packages/ui` | Accepted |

Full ADR files live in `docs/adr/` using the Michael Nygard format (context, decision, consequences).

## Part 3. Design System

### 3.1 Design Intent

The Studio blends four things on purpose: the **emotional friendliness** of Duolingo (chunky tactile buttons, a visible learning path, warm voice), the **engagement energy** of TikTok (snappy vertical rhythm, swipeable cards, a lively cohort Pulse feed), **Apple-level polish** (generous space, precise alignment, perfect easing, strict accessibility), and a **futuristic AI atmosphere** (deep navy canvas, aurora gradients, glass layers, a living guide orb).

The product must feel hopeful, vibrant, motivating, immersive, energetic, and emotionally safe. It must never look like a generic admin template.

| Portal | Mood | Default theme | Density |
|---|---|---|---|
| My Studio (students) | Expedition journal: immersive, warm, rewarding | Dark (signature), light available | Spacious; 48 px touch targets |
| Review & Operations (staff) | Precision instrument: calm, fast, quiet | Follows system | Dense; no confetti, no streaks |
| Impact and public pages | Editorial: clean, credible | Light first | Reading-focused |

The complete UI/UX specification, with screen-by-screen detail, lives in the Master Build Prompt (RCIL-LS-PROMPT-003, Part 4), which decides visual design. This part is the design standard that supports it. **[Provisional: awaiting Leandre / CTO]** **UI 0.5** (the design the product owner approved as exactly the intended look) is the visual baseline; its reference files live in `docs/design/ui-0.5`, and any deviation needs the product owner's sign-off (UI-15). On 22 December 2026 Leandre approved the redesigned studio screens (30 screens) as UI 0.5, the look to build from. The images and source are in the project folder under design/studio-screens and go into `docs/design/ui-0.5` when the repository is set up. Where an approved screen and a written design rule differ on look, the approved screen wins. Names, numbers, and dates on the screens are examples, not requirements. The other 20 screens, among them the course page, live session list, student profile, course builder, Learning Space, Impact, public paper, and admin screens, were drawn the same day in the same style and are waiting for Leandre's review. Until then, TDB-002 Part 3.13 and PROMPT-003 Part 4 decide where they differ. Team Chat is not drawn, because it waits for ADR-009.

### 3.2 Colour System

All colours are CSS variables defined once; components never contain raw hex values. **Contrast rule:** white text on the bright blues, cyan, green, or gold fails WCAG, so text on those fills uses Dark Background navy (#0F172A). White text is allowed on purple. The CI accessibility check (axe-core) is the final authority.

#### Brand colours

| Swatch | Token | Hex | Role |
|---|---|---|---|
| ■ | `--blue-300` Primary Blue | #58CCFF | Highlights, glow, links on dark, active node ring |
| ■ | `--blue-500` Secondary Blue | #1CB0F6 | Primary buttons, key actions, progress fill |
| ■ | `--blue-600` Deep Accent Blue | #1899D6 | Button depth edge, pressed state, links on light |
| ■ | `--purple-600` Growth Purple | #7C3AED | Growth, Draft status, gradient stop |
| ■ | `--cyan-400` Cyan Glow | #22D3EE | Glow, guide orb highlight, data accents |
| ■ | `--green-400` Success Green | #58CC77 | Verified, success, On Track |
| ■ | `--gold-400` Achievement Gold | #FACC15 | Achievements, Peer Reviewed, celebration |
| ■ | `--ink-900` Dark Background | #0F172A | Base canvas (dark theme), text on bright fills |

#### Surfaces and text

| Token | Dark theme | Light theme |
|---|---|---|
| `--bg` | #0F172A | #F3F8FD |
| `--bg-deep` | #0A1020 | #E8F1FA |
| `--surface` | #141E36 | #FFFFFF |
| `--glass` | rgba(255,255,255,0.06) | rgba(255,255,255,0.72) |
| `--glass-border` | rgba(255,255,255,0.14) | rgba(15,23,42,0.08) |
| `--text` | #F1F5F9 | #0F172A |
| `--text-muted` | #A5B4CC | #475569 |
| `--link` | #58CCFF | #0B6EA8 |

#### Status colours (fixed meaning across the product)

| Swatch | Status | Solid | Icon | Used also for |
|---|---|---|---|---|
| ■ | Verified Outcome | #58CC77 | check-circle | On Track |
| ■ | Under Review | #FF9F1C | clock | Needs Conversation |
| ■ | Peer Reviewed | #FACC15 | users | Achievements (gold) |
| ■ | Revision Needed | #FF5C5C | rotate-ccw | At Risk, destructive actions |
| ■ | Draft / Working | #7C3AED | pencil | Active writing |

On light surfaces, status text uses deeper tones (green #1B7A38, orange #9A5200, gold #7A5E00, red #A4232F, purple #5B21B6) over soft fills. In dark mode the fill is the solid colour at 16 to 20 percent opacity with the bright tone as text. Draft / Working is the exception: its fill is #7C3AED at 20 percent and its text and icon are #B79BFF (contrast about 6.6:1), because #7C3AED text is too dark to read on navy. Revision Needed text and icon on the dark theme are #FF7A7A over the #FF5C5C fill, as in the approved screens.

#### Signature gradients

```
--grad-aurora: linear-gradient(135deg, #1CB0F6 0%, #7C3AED 58%, #22D3EE 100%);
--grad-growth: linear-gradient(135deg, #58CC77 0%, #22D3EE 100%);
--grad-gold:   linear-gradient(135deg, #FACC15 0%, #FF9F1C 100%);
--grad-night:  radial-gradient(1200px 600px at 20% -10%, rgba(28,176,246,.28), transparent 60%),
               radial-gradient(900px 500px at 90% 0%, rgba(124,58,237,.26), transparent 55%), #0F172A;
```

#### Rules

- Gradients carry meaning: aurora for brand moments, growth for progress, gold for achievement. No decorative gradients.
- Red appears only for Revision Needed, At Risk, and destructive actions. Green means verified or success only. Gold is reserved for achievements and Peer Reviewed.
- Never more than one saturated gradient block in a single viewport region.
- Status is never colour alone: always colour plus icon plus label.

### 3.3 Typography

| Role | Font | Notes |
|---|---|---|
| Interface and display | Inter Variable, preceded on Apple devices by the system SF Pro stack | Bold expressive headlines (weight 800, tracking -0.02em), large readable body |
| Data, code, counters | JetBrains Mono | Tabular numerals on every counter |
| Published research papers | Source Serif 4 | Only on public papers and the Impact portal |

Fonts are self-hosted through @fontsource-variable/inter and @fontsource/jetbrains-mono; SF Pro is used only where installed and never bundled. No third-party font CDN.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| display | 48 / 52 (36 / 40 on mobile) | 800 | Greetings, celebration screens |
| h1 | 34 / 40 | 800 | Page titles |
| h2 | 26 / 32 | 700 | Section titles |
| h3 | 20 / 28 | 700 | Card titles |
| body-lg | 18 / 28 | 450 | Workbook text, lead copy |
| body | 16 / 26 | 450 | Default (staff portal uses 15) |
| small | 14 / 20 | 500 | Table cells, secondary |
| caption | 12 / 16 | 600 | Badges and labels |
| stat | 40 / 44 | 800, tabular | Big numbers |

Workbook text is capped at 68 to 72 characters per line.

### 3.4 Visual Language, Spacing, Elevation

- **Glassmorphism:** panels use `--glass` with a 16 px backdrop blur, a 1 px glass border, and an inner top highlight.
- **Floating cards:** three planes (canvas, glass card, floating element); cards lift 2 to 4 px on hover with a soft glow in their state colour.
- **Glow, not shadow:** tinted shadows such as 0 8px 32px rgba(28,176,246,.18); never pure black.
- **Radii:** controls 12 px, cards 20 px, hero panels 28 px, pills and avatars full.
- **Atmosphere (student portal):** night gradient canvas, a 2 percent noise texture, and two blurred aurora blobs with slight scroll parallax.
- **Icons:** Lucide at 1.75 px stroke plus a small set of custom filled illustrations in the brand colours (hills, houses, papyrus, river, field notebook, quadrat frame, wetland reeds, terraced hills). No emoji as icons, no face mascots.
- **Grid:** 4 px base; scale 4, 8, 12, 16, 20, 24, 32, 40, 56, 80. Breakpoints 360, 640, 768, 1024, 1280, 1536.
- **Navigation:** student desktop uses a floating glass left rail; student mobile uses a floating glass bottom pill with a raised centre Write action, and each selection gives a short spring "bounce" (see 3.13); staff uses a dark left rail, a top bar, and a command palette (Cmd or Ctrl + K).
- Touch targets: 48 px minimum on the student portal and on every touch viewport; 44 px on the staff portal with pointer input (UI-12). Safe-area insets respected on notched phones.

### 3.5 Motion

Motion explains change and rewards effort. It never blocks a task.

| Pattern | Specification |
|---|---|
| Durations | 90 ms instant, 160 ms fast, 240 ms base, 400 ms slow, 700 ms hero |
| Easing | Entrances cubic-bezier(.16,1,.3,1); exits cubic-bezier(.7,0,.84,0); taps and cards use a spring (stiffness 380, damping 30) |
| Page change | Shared-element where possible, otherwise fade plus 12 px rise |
| Tactile buttons | Chunky 3D: solid fill with a 4 px darker bottom edge; hover lightens and glows; on press the fill darkens to about 96% brightness, the button drops 3 px and the edge collapses in 90 ms; springs back on release; optional haptic tick. Full state table in 3.13 |
| Floating | Hero cards and the guide orb bob 6 px on a 6 to 8 s loop (transform only) |
| Glow pulse | Active journey node and the Promote button pulse for 2.4 s loops, stopping after 12 s |
| Lists | Staggered entrance, 28 ms step, at most 10 items animated |
| Progress | Rings and bars animate in 700 ms with slight overshoot; numbers tween |
| Word counter | Updates at most twice per second; ring flashes at 25, 50, 75, and 100 percent of target |
| Verified | Check-mark draw (400 ms), glow burst, confetti (canvas-confetti, 60 particles in brand colours) |
| Promote to Complete Research Paper | Sections lift, fly together into a page, the page flips to a preview, confetti; reduced-motion users get a step-by-step wizard |
| Loading | Shimmer skeletons shaped like content; cold start shows the breathing guide orb and "Waking the studio" |
| Mobile gestures | Swipe on next-action cards, pull to refresh, long-press quick actions, scroll-snap on journey nodes |

Every animation honours prefers-reduced-motion and the in-app Reduce effects setting. Only transform and opacity animate. Nothing runs longer than 700 ms except ambient loops.

### 3.6 Core Components

Built once in `packages/ui`, documented in Storybook, tested with axe. Bespoke, not stock.

Button (primary 3D, secondary glass, ghost, destructive, icon, Write action); Input, Textarea, Select, Combobox, Date picker; Checkbox, Radio, Switch; Tabs; Dialog, Drawer, mobile Sheet; Menu; Toast; Tooltip; **GlassCard**; **StatusBadge**; **ProgressRing**; **ProgressBar**; **MilestoneStepper**; **JourneyMap** (six-node path); **StatCard**; **OutcomeCoverageGrid** (bento); **ConstellationView**; **EvidenceCard**; **Dropzone** (magnetic); **WritingMeter**; **SaveIndicator**; **GuideOrb**; **NextActionCard** (swipeable); **PulseFeedItem**; **AchievementToast**; **ReviewQueueRow**; **DecisionPanel**; **CommentThread**; **RealWorldLensBadge**; **CohortHealthDonut**; **SLAGauge**; **DataTable** (virtualised); **CommandPalette**; **EmptyState**; **Skeleton**; **ConfettiBurst**.

**Added in v1.2:** LiveSessionBar; ParticipantSharePanel and BeingShownBanner; ExercisePad; SlideViewer (pdf.js); SpotlightPicker; HostConsole; ProjectionCanvas; ClassRoster; ChannelList; MessageList; MessageComposer; ReportDialog; LearningTrackCard; LessonPlayer; QuizCard; SandboxBadge; BottomNav (floating, bounce) and AiSlot (reserved; renders nothing in v1.x). Every component implements the interaction states of 3.13.

### 3.7 Portals and Screens

#### Student portal, "My Studio"

| Route | Screen |
|---|---|
| `/studio` | Home: time-aware greeting, weekly writing ring, week streak, guide orb, next-action hero card, journey map, milestone stepper, outcome bento, feedback strip, Pulse |
| `/studio/courses/:code` | Course view: modules, outcomes, deadlines, Real-World Lens |
| `/studio/workbook/:id` | Live Workbook focus world: writing column, outline with maturity chips, evidence dock, comments drawer, version timeline |
| `/studio/evidence` | Evidence Board: bento grid, magnetic dropzone, status filters |
| `/studio/feedback` | Conversation-style feedback inbox with pinned revision prompts |
| `/studio/portfolio` | Portfolio gallery and the Promote flow |
| `/studio/settings` | Profile, notifications, sessions, MFA, privacy, Calm mode, Reduce effects, Data-saver |
| `/studio/live` | Live sessions for the student's cohort; join with one tap |
| `/studio/live/:id` | Participant view: exercise pad, resources, slide follow, Share and Stop sharing, Being shown banner |
| `/studio/chat` | Team Chat: channels, direct messages (when `CHAT_ENABLED`) |

#### Staff portal, "Review & Operations Studio"

| Route | Screen |
|---|---|
| `/ops` | Overview: cohort health donut, SLA gauge, output totals, items at SLA risk |
| `/ops/queue` | Evidence Approval Queue with split-view review and keyboard shortcuts (J, K, V, R, F, A) |
| `/ops/cohorts/:id` | Roster with milestone bars and health reasons |
| `/ops/students/:id` | Student profile: workbook, evidence, history |
| `/ops/analytics` | Turnaround, output, coverage, reviewer load |
| `/ops/builder` | Course and Rubric Builder |
| `/ops/publications` | Publication approvals |
| `/ops/reports` | Accreditation and funder exports |
| `/admin/users`, `/admin/audit`, `/admin/settings` | Administration |
| `/ops/live` | Live sessions: schedule, start, host console list |
| `/ops/live/:id` | Host console: mode switch, slides, exercise, class roster, spotlight, projection code, end session |
| `/ops/chat` | Team Chat, staff-only channels and moderation (when `CHAT_ENABLED`) |
| `/ops/learn` | **Learning Space** (graduation-cap icon, "Staff only" caption): tracks, progress, mandatory items |
| `/ops/learn/:trackId` | Lesson player, knowledge checks |
| `/ops/learn/sandbox` | Practice review on synthetic student work |
| `/admin/learning` | Track and lesson authoring, mandatory flags, completion view |

**Projection View** `/live/:id/projection`: full-screen, read-only, opened by the host or with a short-lived view-only code; large type, high contrast, no notifications, never any personal data beyond what the spotlighted participant shares. **Funder portal** `/impact`: read-only aggregates and approved portfolios. **Public** `/p/:token` and `/portfolio/:slug/:token`: published papers, plus verified artifacts the student has agreed to show. A wrong or revoked token returns 404.

### 3.8 Accessibility and Content Rules

- WCAG 2.2 AA is a build requirement. Visible 3 px focus ring (`--blue-300` on dark, #0B6EA8 on light) with a 2 px offset.
- Complete keyboard paths for the editor, queue, dialogs, and drag-and-drop; every drag has a button alternative.
- Live regions announce save state, uploads, and decisions; progress rings carry text labels such as "Outcome coverage: 7 of 12 verified"; charts have table alternatives.
- **Voice:** warm, plain, specific. Action labels name what happens ("Create my account", never "Submit"). Chat and live copy stays kind and specific, for example "You are being shown on the class screen. You can stop any time." "You are offline. Keep writing; everything is safe on this device." Never "Something went wrong".
- **Seed content** uses realistic Rwandan names, places, and units: Nyabarongo wetland transects, Akagera quadrats, Lake Kivu water sampling, Kigali green-space briefs. Times in Africa/Kigali. Banned: lorem ipsum, placeholder names, and filler marketing phrases.

### 3.9 Tokens as Code

```
:root {
  --blue-300: #58CCFF;  --blue-500: #1CB0F6;  --blue-600: #1899D6;
  --purple-600: #7C3AED; --cyan-400: #22D3EE;
  --green-400: #58CC77; --gold-400: #FACC15;  --ink-900: #0F172A;
  --orange-400: #FF9F1C; --red-400: #FF5C5C;

  --bg: #0F172A; --bg-deep: #0A1020; --surface: #141E36;
  --glass: rgba(255,255,255,.06); --glass-border: rgba(255,255,255,.14);
  --text: #F1F5F9; --text-muted: #A5B4CC; --text-on-bright: #0F172A;
  --link: #58CCFF;

  --st-verified: #58CC77; --st-review: #FF9F1C; --st-peer: #FACC15;
  --st-revision: #FF5C5C; --st-draft: #7C3AED;
  --st-draft-text: #B79BFF;            /* text and icon on the dark theme; --st-draft stays the fill */

  --r-control: 12px; --r-card: 20px; --r-hero: 28px;
  --dur-instant: 90ms; --dur-fast: 160ms; --dur-base: 240ms;
  --dur-slow: 400ms; --dur-hero: 700ms;
  --ease-out: cubic-bezier(.16,1,.3,1); --ease-in: cubic-bezier(.7,0,.84,0);
}
:root[data-theme="light"] {
  --bg: #F3F8FD; --bg-deep: #E8F1FA; --surface: #FFFFFF;
  --glass: rgba(255,255,255,.72); --glass-border: rgba(15,23,42,.08);
  --text: #0F172A; --text-muted: #475569; --link: #0B6EA8;
  --st-draft-text: #5B21B6;
}
@supports not (backdrop-filter: blur(1px)) { .glass { background: var(--surface); } }
:root[data-effects="reduced"] *, :root[data-data-saver="on"] * {
  animation: none !important; backdrop-filter: none !important;
}
@media (prefers-reduced-motion: reduce) {
  * { animation-duration: .01ms !important; transition-duration: .01ms !important; }
}
```

### 3.10 Engagement System (private, kind, optional)

| Feature | Rule |
|---|---|
| Weekly writing ring | Weekly, not daily: research is not a daily grind. The goal in words is set by the student. |
| Week streak | Counts weeks with at least one meaningful session; one automatic rest week per term so illness or fieldwork never breaks it. |
| Outcome Constellation | Each verified outcome lights a star; a complete course completes a named constellation. |
| Achievements | First 500 words, First verified outcome, Field Photographer (first 10 field photos, with or without location; adding a location stays optional), Data Wrangler, Revision Champion, Course Complete, First Publication. |
| Pulse feed | Opt-in cohort wins only; needs both the student and the course lead to enable it. No public leaderboards. |
| Studio Guide | A rule-based orb with at most two nudges per session. No generative AI in v1.0. |
| Boundaries | Staff never see streaks as performance data; streaks never feed cohort health; Calm mode switches everything off. |

### 3.11 Effects Control and Performance

- Backdrop blur is expensive on low-end phones. The interface detects support and device capability and falls back to solid surfaces with borders.
- Settings provide **Calm mode**, **Reduce effects**, and **Data-saver** (no ambient animation, confetti, parallax, blur, or automatic image loading).
- Ambient loops pause when the tab is hidden or the element is off-screen.
- The app is an installable PWA with an offline shell and an IndexedDB-backed workbook.
- Budgets: student dashboard JavaScript at most 250 KB compressed; LCP under 2.5 s on 4G; INP under 200 ms.

### 3.12 Look-and-Feel Checklist (applied in every review)

1. Every screen has one hero element, a clear hierarchy, and intentional negative space.
2. Cards vary in size and span; bento layouts rather than rows of identical boxes.
3. Illustration, icons, motion, and copy share one personality.
4. Real content and realistic data shapes everywhere.
5. Every tappable element has hover, press, focus, and success feedback.
6. Empty, loading, error, offline, and success states are designed, not defaults.
7. Gradients mean something: progress, growth, or achievement.
8. Typography has rhythm: confident headings, calm body, tabular numerals.
9. The staff portal feels like a precision instrument; the student portal like an expedition journal.
10. A reviewer who has never seen the code should believe a design studio made it.

### 3.13 Interaction Standard (UI 0.5)

These rules apply to every control in both portals and are implemented once in `packages/ui`.

**Rule 1. One primary action per screen.** Each screen or form has one primary (3D, filled) action. Everything else is secondary (glass) or ghost. Sign-in has one primary action, **Sign in**. "Forgot password?" and "Use a recovery code" are ghost buttons. There is no "Create account" on sign-in because accounts are invitation-only; the invitation screen has one primary action, **Create my account**.

**Rule 2. Labels say what happens.**

| Instead of | Use |
|---|---|
| Submit | Sign in, Create my account, Send reset link, Set password and continue |
| OK | Got it, Close, Save changes |
| Verify (alone) | Verify outcome, Request revision, Leave feedback |
| Send | Submit for review, Send message, Submit for approval |
| Join | Join live session, Start sharing, Stop sharing |
| Done | Mark lesson complete, End session |

**Rule 3. Thumb-sized.** Every control has a hit area of at least 48 by 48 px on touch viewports (icon buttons and navigation items included), with at least 8 px between neighbours. The visible shape may be smaller if the hit area is padded.

**Rule 4. Five states plus focus, on every interactive control.**

| State | Look and behaviour |
|---|---|
| Default | Resting fill, border, and (for primary) 4 px depth edge |
| Hover | Fill lightens by about 8%, soft glow ring in the control's colour (for primary, 0 0 0 4px rgba(88,204,255,.22) plus 0 8px 24px rgba(28,176,246,.30)), lifts 2 px. Pointer devices only |
| Pressed | Fill darkens to about 96% brightness, drops 3 px, depth edge collapses in 90 ms, springs back on release. On touch it applies on pointer down |
| Loading | Inline 18 px spinner before the label, label changes to the progress form ("Creating account..."), control locked (aria-busy, repeat taps ignored), width unchanged so the layout does not jump. After 10 seconds a calm retry hint appears |
| Disabled | Muted (opacity about .48, desaturated), no pointer cursor, cannot be activated, aria-disabled so it stays readable by assistive technology. The reason is written next to the control, never only in a tooltip, because touch users cannot hover |
| Focus | Visible 3 px ring with 2 px offset in every state (see 3.8) |

Under reduced motion, Reduce effects, or Data-saver, lift and glow animation are removed; the colour changes and the press change remain, so the states stay distinguishable.

```
:root {
  --target-min: 48px;
  --state-hover-lighten: 8%;
  --state-press-brightness: .96;
  --state-hover-glow: 0 0 0 4px rgba(88,204,255,.22), 0 8px 24px rgba(28,176,246,.30);
  --state-disabled-opacity: .48;
  --nav-bounce: 240ms;
}
.btn { min-height: var(--target-min); min-width: var(--target-min); }
.btn:hover:not([aria-disabled="true"]):not([aria-busy="true"]) { box-shadow: var(--state-hover-glow); transform: translateY(-2px); }
.btn:active:not([aria-disabled="true"]):not([aria-busy="true"]) { filter: brightness(var(--state-press-brightness)); transform: translateY(3px); }
.btn[aria-busy="true"] { pointer-events: none; cursor: progress; }
.btn[aria-disabled="true"] { opacity: var(--state-disabled-opacity); filter: saturate(.5); cursor: not-allowed; }
```

**Rule 5. Floating bottom navigation (student, mobile).** A floating glass pill with five items (Home, Journey, Write, Evidence, You) and a raised centre **Write** action. Selecting an item plays a spring bounce on its icon (scale 1 to 1.18 to 1, rise 4 px, 240 ms) while the active indicator glides to it. Under reduced motion it becomes a 160 ms cross-fade. Targets are 48 px or larger, the pill respects safe-area insets, and it hides while the keyboard is open. Live sessions and chat are reached from Home (a "Live now" card) and the header icons, so the bar stays at five items.

**Rule 6. Verified by tests.** Storybook interaction tests cover every state of every control; Playwright checks the 48 px target size and the single-primary-action rule on the key screens (journey J22).

### 3.14 Live Studio Screens

- **Host console** (staff). Left: the exercise or slide the host is teaching. Centre: the class roster with aggregate progress (not started, writing, done). Right: spotlight picker, mode switch, projection code, resources. Primary action in each state: **Start session**, then **Open exercise**, then **End session**. No engagement data is shown.
- **Participant view** (student). The exercise pad (the workbook editor in a lighter shell), the host's resources, and a slide-follow strip. One primary action: **Start sharing**, with an unticked "Show my first name" box beside it; once sharing it becomes **Stop sharing**. While spotlighted, a calm persistent banner says "You are being shown on the class screen" with a one-tap **Stop sharing**.
- **Projection View.** Full screen, 24 px minimum body type, high-contrast theme regardless of user theme, no navigation, no toasts, no notifications. It shows the spotlighted exercise text, a small header (session title, and an anonymous label such as "Participant 7"; the first name appears only if the student agreed when they tapped Share **[Provisional: awaiting Leandre / CTO]**), and a status dot. Blank, slide, and class-summary states are supported. It never shows email addresses, comments, messages, or engagement data.
- **States designed, not default:** waiting for host, session ended, connection lost (calm line, writing keeps saving), sharing paused.
- **Venue (OI-09).** Plan for 60 people and one projector. At the 64 KB per second cap, shared writing needs about 0.5 Mbit/s each way, plus the slides. Test the venue before the Phase 2 build. Slides are also offered as an offline PDF.

### 3.15 Team Chat and Learning Space Screens

- **Chat.** Channel list on the left (desktop) or a sheet (mobile), message list in the centre, composer at the bottom with one primary action, **Send message**. Unread badges; mute per channel; **Report message** in the message menu. Staff-only channels show a lock icon and the caption "Staff only". Empty state: "Nothing here yet. Say hello to your cohort."
- **Learning Space.** In the staff left rail the item is labelled **Learning Space** with the graduation-cap icon and the caption "Staff only". The home shows tracks as cards with a progress ring, a "Mandatory" chip where it applies, and a **Continue** primary action. The lesson player has **Mark lesson complete** as its one primary action. Knowledge checks give immediate, kind feedback with an explanation. The sandbox shows a persistent "Practice cohort. Nothing here is real." badge. Staff portal rules apply: no confetti, no streaks, no scores shown to others.

## Part 4. Database Design and Migrations

### 4.1 Conventions

- PostgreSQL 16. Identifiers are `snake_case`; tables are plural nouns.
- Primary keys are UUIDv7 generated by the application, so inserts stay ordered and IDs reveal nothing about volume.
- Every table has `created_at` and `updated_at` (timestamptz, UTC). Tables holding user work also have `deleted_at` for soft delete.
- Emails use citext with a unique index.
- Enumerations are CHECK constraints on text columns (easier to migrate than native enums).
- Foreign keys default to ON DELETE RESTRICT. Cascades are used only for pure child data such as workbook versions.
- **Row-Level Security is enabled on every table that holds user data.** The API role is not a superuser and does not bypass RLS.
- Large content (files, generated PDFs) lives in object storage; the database holds the key, size, type, and checksum.

### 4.2 Entity Relationships

| Entity | Key relationships |
|---|---|
| users | has many `user_roles`, sessions, enrollments, workbooks, artifacts |
| cohorts | has many enrollments and `staff_cohorts`; belongs to one `course_version` track |
| `staff_cohorts` | links one staff member to one cohort as reviewer or course lead; the basis for staff access |
| courses | has many `course_versions`; each version has ordered modules |
| outcomes | belongs to a module; names one of the six milestones |
| modules | has many outcomes; carries word threshold and deadline |
| workbooks | belongs to an enrollment and module; has many `workbook_sections`, each with many `workbook_versions` |
| artifacts | belongs to a user; has many `artifact_versions`; linked to outcomes through `evidence_links` |
| `review_items` | points to one artifact or one workbook section; has an assignee, SLA timestamps, and decisions |
| comments | threaded; attached to an artifact, a workbook range, or a review item |
| `milestone_progress` | one row per enrollment per milestone stage, so a student in six courses has six sets of six |
| publications | belongs to an enrollment; points to the compiled files; has approval and consent records |
| portfolios | one per student; opens through a random revocable link; has many `portfolio_items` |
| `portfolio_items` | one verified artifact the student has agreed to show |
| `audit_log` | append-only; references actor and target by ID only; the IP address is in `audit_ip`, which can be deleted |

### 4.3 Core Schema (reference DDL)

The build must create these tables with at least these columns. Additional columns are allowed; removals need a change request.

```
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY,
  email citext NOT NULL UNIQUE,
  full_name text NOT NULL,
  password_hash text,
  email_verified_at timestamptz,
  mfa_secret_enc bytea,
  mfa_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'invited'
    CHECK (status IN ('invited','active','locked','deactivated')),
  failed_logins int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL CHECK (role IN
    ('student','reviewer','course_lead','admin','funder')),
  granted_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  token_hash bytea NOT NULL UNIQUE,      -- SHA-256 of the cookie token
  csrf_secret bytea NOT NULL,
  ip inet, user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE TABLE courses (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,             -- RES 101 ... RES 606
  title text NOT NULL,
  sequence_no int NOT NULL UNIQUE CHECK (sequence_no BETWEEN 1 AND 6)
);
CREATE TABLE course_versions (
  id uuid PRIMARY KEY,
  course_id uuid NOT NULL REFERENCES courses(id),
  version_no int NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','published','retired')),
  prerequisites jsonb NOT NULL DEFAULT '[]',
  published_at timestamptz,
  UNIQUE (course_id, version_no)
);

CREATE TABLE modules (
  id uuid PRIMARY KEY,
  course_version_id uuid NOT NULL REFERENCES course_versions(id),
  position int NOT NULL,
  title text NOT NULL,
  word_target int,
  due_at timestamptz,
  real_world_lens text,                  -- e.g. 'RCIL Fieldwork Manual v4.2'
  UNIQUE (course_version_id, position)
);

CREATE TABLE outcomes (
  id uuid PRIMARY KEY,
  module_id uuid NOT NULL REFERENCES modules(id),
  code text NOT NULL,                    -- e.g. '1.2'
  title text NOT NULL,
  rubric jsonb NOT NULL DEFAULT '{}',
  required boolean NOT NULL DEFAULT true,
  milestone text NOT NULL CHECK (milestone IN ('literature_review','methodology',
  'data_protocols','analysis_plan','evidence_synthesis','staff_verification')),
  UNIQUE (module_id, code)
);

CREATE TABLE cohorts (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  lead_id uuid REFERENCES users(id)      -- main contact only; gives no access
);
CREATE TABLE staff_cohorts (              -- who may see which cohort
  staff_id uuid NOT NULL REFERENCES users(id),
  cohort_id uuid NOT NULL REFERENCES cohorts(id),
  role text NOT NULL CHECK (role IN ('reviewer','course_lead')),
  assigned_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_id, cohort_id, role)
);

CREATE TABLE enrollments (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  cohort_id uuid NOT NULL REFERENCES cohorts(id),
  course_version_id uuid NOT NULL REFERENCES course_versions(id),
  health text NOT NULL DEFAULT 'on_track'
    CHECK (health IN ('on_track','needs_conversation','at_risk')),
  health_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, course_version_id)
);

CREATE TABLE milestone_progress (
  enrollment_id uuid NOT NULL REFERENCES enrollments(id),
  stage text NOT NULL CHECK (stage IN ('literature_review','methodology',
  'data_protocols','analysis_plan','evidence_synthesis','staff_verification')),
  completed_at timestamptz,
  PRIMARY KEY (enrollment_id, stage)
);

CREATE TABLE workbooks (
  id uuid PRIMARY KEY,
  enrollment_id uuid NOT NULL REFERENCES enrollments(id),
  module_id uuid NOT NULL REFERENCES modules(id),
  owner_id uuid NOT NULL REFERENCES users(id),
  revision int NOT NULL DEFAULT 0,
  word_count int NOT NULL DEFAULT 0,
  active_seconds int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (enrollment_id, module_id)
);

CREATE TABLE workbook_sections (
  id uuid PRIMARY KEY,
  workbook_id uuid NOT NULL REFERENCES workbooks(id) ON DELETE CASCADE,
  position int NOT NULL,
  title text NOT NULL,
  maturity text NOT NULL DEFAULT 'outline'
    CHECK (maturity IN ('outline','drafting','revising','final')),
  content_md text NOT NULL DEFAULT '',
  content_html_clean text NOT NULL DEFAULT '',   -- sanitised on write
  word_count int NOT NULL DEFAULT 0
);

CREATE TABLE workbook_versions (
  id uuid PRIMARY KEY,
  section_id uuid NOT NULL REFERENCES workbook_sections(id) ON DELETE CASCADE,
  revision int NOT NULL,
  content_md text NOT NULL,
  saved_by uuid NOT NULL REFERENCES users(id),
  retained_reason text CHECK (retained_reason IN
    ('submitted','verified','published')),       -- set: never pruned
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE artifacts (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id),
  enrollment_id uuid NOT NULL REFERENCES enrollments(id),
  title text NOT NULL,
  description text,
  kind text NOT NULL,
  storage_key text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 bytea NOT NULL,
  status text NOT NULL DEFAULT 'uploading' CHECK (status IN
    ('uploading','quarantined','draft','under_review','peer_reviewed',
     'revision_needed','verified')),
  current_version int NOT NULL DEFAULT 1,
  verified_version int,                   -- last verified version; stays valid
                                          -- while a newer one is reviewed
  peer_review_enabled boolean NOT NULL DEFAULT false,  -- set by the course lead
  captured_at timestamptz,
  geo jsonb,                              -- only if the student opted in
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE evidence_links (
  artifact_id uuid NOT NULL REFERENCES artifacts(id),
  outcome_id uuid NOT NULL REFERENCES outcomes(id),
  PRIMARY KEY (artifact_id, outcome_id)
);

CREATE TABLE review_items (
  id uuid PRIMARY KEY,
  enrollment_id uuid NOT NULL REFERENCES enrollments(id),
  artifact_id uuid REFERENCES artifacts(id),
  section_id uuid REFERENCES workbook_sections(id),
  assignee_id uuid REFERENCES users(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  first_response_at timestamptz,
  decided_at timestamptz,
  decision text CHECK (decision IN
    ('verified','revision_requested','feedback_only')),
  CHECK ((artifact_id IS NOT NULL) <> (section_id IS NOT NULL))
);

CREATE TABLE comments (
  id uuid PRIMARY KEY,
  parent_id uuid REFERENCES comments(id),
  author_id uuid NOT NULL REFERENCES users(id),
  artifact_id uuid REFERENCES artifacts(id),
  section_id uuid REFERENCES workbook_sections(id),
  range_anchor jsonb,
  body text NOT NULL,
  kind text NOT NULL DEFAULT 'comment'
    CHECK (kind IN ('comment','revision_prompt','peer_feedback')),
  state text NOT NULL DEFAULT 'open' CHECK (state IN
    ('open','addressed','resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE publications (
  id uuid PRIMARY KEY,
  enrollment_id uuid NOT NULL REFERENCES enrollments(id),
  title text NOT NULL,
  html_key text, pdf_key text,
  status text NOT NULL DEFAULT 'rendering' CHECK (status IN
    ('rendering','pending_approval','approved','published','revoked')),
  approved_by uuid REFERENCES users(id),
  consent_at timestamptz,
  visibility text NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private','link','portfolio')),
  share_token_hash bytea UNIQUE,
  keep_anonymised_copy boolean NOT NULL DEFAULT false,
  anonymised_copy_consent_at timestamptz,
  CHECK (NOT keep_anonymised_copy OR anonymised_copy_consent_at IS NOT NULL)
);

CREATE TABLE portfolios (
  id uuid PRIMARY KEY,
  student_id uuid NOT NULL UNIQUE REFERENCES users(id),
  slug text NOT NULL UNIQUE,              -- random words, never the name
  share_token_hash bytea UNIQUE,          -- 128-bit token, hash only
  visibility text NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private','link')),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE portfolio_items (            -- verified artifacts only
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  artifact_id uuid NOT NULL REFERENCES artifacts(id),
  consent_at timestamptz NOT NULL,
  PRIMARY KEY (portfolio_id, artifact_id)
);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  action text NOT NULL,
  target_type text, target_id uuid,
  detail jsonb NOT NULL DEFAULT '{}'      -- IDs only: no names, emails, or IPs
);
-- append-only: revoke UPDATE and DELETE from the application role

CREATE TABLE audit_ip (                   -- deletable, unlike audit_log
  audit_id bigint PRIMARY KEY REFERENCES audit_log(id),
  ip inet NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

Supporting tables not shown (invitations, `email_changes`, `password_resets`, `mfa_recovery_codes`, notifications, `notification_prefs`, `email_outbox`, `artifact_versions`, `writing_events`, `export_jobs`, settings, consents, jobs) follow the same conventions. In `artifact_versions`, each version keeps its own number, storage key, size, and checksum.

**Added in v1.3.** `report_releases` records which finished report was released to which funder. **[Provisional: awaiting Leandre / CTO]**

```
CREATE TABLE report_releases (
  export_job_id uuid NOT NULL REFERENCES export_jobs(id),
  funder_id uuid NOT NULL REFERENCES users(id),
  released_by uuid NOT NULL REFERENCES users(id),
  released_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (export_job_id, funder_id)
);
```

**How milestones work.** Every outcome names one of the six milestones. **[Provisional: awaiting course leads and CTO]** Progress is stored per enrollment, so each course has its own set of six stages. A stage is complete when every required outcome with that milestone in the course version is verified. The `staff_verification` stage is complete only when every required outcome in the course version is verified, whatever milestone it names. A stage with no required outcomes shows "Not part of this course", has no `completed_at`, and is left out of progress. The course builder warns about it before publishing.

**Added in v1.1:** `engagement_weeks` (`user_id`, `week_start`, words, sessions, `goal_words`, `rest_week`), achievements (`user_id`, code, `earned_at`), and `user_prefs` (`calm_mode`, `reduce_effects`, `data_saver`, `pulse_opt_in`, sound, haptics). RLS: a user reads and writes only their own rows; staff and funders have no access.

#### 4.3a Added in v1.2

Same conventions as 4.1. Foreign keys are RESTRICT unless stated. RLS is enabled and forced on every table below. The four chat tables (channels, `channel_members`, messages, `message_reports`) are created only if ADR-009 is Accepted.

```
CREATE TABLE live_sessions (
  id uuid PRIMARY KEY,
  cohort_id uuid REFERENCES cohorts(id),
  module_id uuid REFERENCES modules(id),
  host_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  mode text NOT NULL DEFAULT 'learning' CHECK (mode IN ('learning','presentation')),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','live','ended','cancelled')),
  starts_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  current_slide int NOT NULL DEFAULT 0,
  spotlight_user_id uuid REFERENCES users(id),
  staff_only boolean NOT NULL DEFAULT false,      -- staff training sessions
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cohort_id IS NOT NULL OR staff_only)
);
CREATE TABLE live_participants (
  session_id uuid NOT NULL REFERENCES live_sessions(id),
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL DEFAULT 'participant' CHECK (role IN ('host','co_host','participant')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  share_consent_at timestamptz,                   -- null until the student taps Share
  sharing boolean NOT NULL DEFAULT false,
  show_name boolean NOT NULL DEFAULT false,       -- first name only if agreed at Share
  PRIMARY KEY (session_id, user_id)
);
CREATE TABLE teaching_resources (
  id uuid PRIMARY KEY,
  uploader_id uuid NOT NULL REFERENCES users(id),
  module_id uuid REFERENCES modules(id),
  live_session_id uuid REFERENCES live_sessions(id),
  learning_lesson_id uuid,                        -- FK added with lessons below
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('slides','handout','dataset','other')),
  storage_key text NOT NULL,
  viewer_pdf_key text,                            -- uploaded or converted PDF for in-browser viewing
  size_bytes bigint NOT NULL CHECK (size_bytes <= 52428800),
  sha256 bytea NOT NULL,
  status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading','quarantined','ready')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE TABLE exercises (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES live_sessions(id),
  prompt_md text NOT NULL,
  resource_id uuid REFERENCES teaching_resources(id),
  word_target int,
  time_box_seconds int,
  opened_at timestamptz,
  closed_at timestamptz
);
CREATE TABLE exercise_responses (
  id uuid PRIMARY KEY,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  user_id uuid NOT NULL REFERENCES users(id),
  section_id uuid REFERENCES workbook_sections(id),   -- the response is ordinary workbook content
  progress text NOT NULL DEFAULT 'not_started' CHECK (progress IN ('not_started','writing','done')),
  snapshot_md text,                                    -- only with host and student agreement
  snapshot_consent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exercise_id, user_id)
);
CREATE TABLE projection_tokens (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES live_sessions(id),
  token_hash bytea NOT NULL UNIQUE,                    -- 128-bit token, hash only
  created_by uuid NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE TABLE channels (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('cohort','course','staff','direct','session')),
  name text,
  cohort_id uuid REFERENCES cohorts(id),
  live_session_id uuid REFERENCES live_sessions(id),
  created_by uuid REFERENCES users(id),
  retention_days int,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE channel_members (
  channel_id uuid NOT NULL REFERENCES channels(id),
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member','moderator')),
  muted boolean NOT NULL DEFAULT false,
  last_read_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
CREATE TABLE messages (
  id uuid PRIMARY KEY,
  channel_id uuid NOT NULL REFERENCES channels(id),
  author_id uuid NOT NULL REFERENCES users(id),
  parent_id uuid REFERENCES messages(id),
  body text NOT NULL CHECK (char_length(body) <= 4000),
  attachments jsonb NOT NULL DEFAULT '[]',
  authored_by text NOT NULL DEFAULT 'human' CHECK (authored_by IN ('human','ai_assisted','ai')),
  hidden_at timestamptz, hidden_by uuid REFERENCES users(id),
  edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE message_reports (
  id uuid PRIMARY KEY,
  message_id uuid NOT NULL REFERENCES messages(id),
  reporter_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL,
  resolved_at timestamptz, resolved_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learning_tracks (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  summary text,
  skill_tags text[] NOT NULL DEFAULT '{}',
  mandatory boolean NOT NULL DEFAULT false,
  version_no int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE lessons (
  id uuid PRIMARY KEY,
  track_id uuid NOT NULL REFERENCES learning_tracks(id),
  position int NOT NULL,
  title text NOT NULL,
  body_md text NOT NULL DEFAULT '',
  est_minutes int,
  UNIQUE (track_id, position)
);
ALTER TABLE teaching_resources
  ADD FOREIGN KEY (learning_lesson_id) REFERENCES lessons(id);
CREATE TABLE quiz_items (
  id uuid PRIMARY KEY,
  lesson_id uuid NOT NULL REFERENCES lessons(id),
  question text NOT NULL,
  options jsonb NOT NULL,
  correct_index int NOT NULL,
  explanation text NOT NULL
);
CREATE TABLE lesson_progress (
  user_id uuid NOT NULL REFERENCES users(id),
  lesson_id uuid NOT NULL REFERENCES lessons(id),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY (user_id, lesson_id)
);
CREATE TABLE quiz_attempts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  quiz_item_id uuid NOT NULL REFERENCES quiz_items(id),
  chosen_index int NOT NULL,
  correct boolean NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

-- AI-readiness (reserved; no rows and no endpoints in v1.x)
CREATE TABLE ai_consents (
  user_id uuid NOT NULL REFERENCES users(id),
  scope text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, scope)
);
CREATE TABLE service_principals (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  scopes jsonb NOT NULL DEFAULT '[]',
  token_hash bytea NOT NULL UNIQUE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

-- Column additions to existing tables (expand step, all default-off)
ALTER TABLE cohorts      ADD COLUMN is_sandbox boolean NOT NULL DEFAULT false;
ALTER TABLE user_prefs   ADD COLUMN ai_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE artifacts    ADD COLUMN ai_processing_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE comments     ADD COLUMN authored_by text NOT NULL DEFAULT 'human'
    CHECK (authored_by IN ('human','ai_assisted','ai'));
ALTER TABLE workbook_versions ADD COLUMN authored_by text NOT NULL DEFAULT 'human'
    CHECK (authored_by IN ('human','ai_assisted','ai'));
```

Settings keys added: live.enabled, chat.enabled, `resources.max_mb_staff` (default 50), resources.conversion (off or on), ai.enabled (false), ai.capabilities (empty object), `chat.retention_days` (default 365 after cohort end) and `chat.direct_retention_days` (default 365 from sending, for direct and staff-only messages), both pending OI-03. Added in v1.3: `sla.pause_weekends` (default false) and `audit.ip_retention_days` (empty until the CTO and legal counsel set a maximum period; until then `audit_ip` rows are deleted when the user is erased). Live frames are never written to the database. Teaching resources accept the extensions of FR-EVD-004 plus PPTX; macro-enabled formats are rejected.

### 4.4 Row-Level Security Pattern

The API sets identity at the start of every transaction:

```
  SELECT set_config('app.user_id', $1, true), set_config('app.roles', $2, true);
```

Policies read those settings through helper functions. Example for artifacts:

```
ALTER TABLE artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE artifacts FORCE ROW LEVEL SECURITY;
CREATE POLICY artifacts_owner ON artifacts
  USING (owner_id = app_user_id());
CREATE POLICY artifacts_staff_read ON artifacts FOR SELECT
  USING (
    status NOT IN ('uploading','quarantined')
    AND (
      app_has_role('admin')
      OR EXISTS (SELECT 1                          -- assigned to the cohort
           FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
           WHERE e.id = artifacts.enrollment_id
             AND sc.staff_id = app_user_id() AND app_has_role(sc.role))
      OR EXISTS (SELECT 1                          -- or assigned to this review
           FROM review_items ri
           WHERE ri.artifact_id = artifacts.id AND ri.assignee_id = app_user_id()
             AND (app_has_role('reviewer') OR app_has_role('course_lead')))
    )
  );
CREATE POLICY artifacts_staff_decide ON artifacts FOR UPDATE
  USING (                                          -- same rule, admin included
    status NOT IN ('uploading','quarantined')
    AND (
      app_has_role('admin')
      OR EXISTS (SELECT 1
           FROM enrollments e JOIN staff_cohorts sc ON sc.cohort_id = e.cohort_id
           WHERE e.id = artifacts.enrollment_id
             AND sc.staff_id = app_user_id() AND app_has_role(sc.role))
      OR EXISTS (SELECT 1
           FROM review_items ri
           WHERE ri.artifact_id = artifacts.id AND ri.assignee_id = app_user_id()
             AND (app_has_role('reviewer') OR app_has_role('course_lead')))
    )
  );
```

Policies on enrollments use `staff_cohorts`, and policies on `review_items` use its own `enrollment_id` and `assignee_id`. Neither reads artifacts, so the policies cannot call each other in a loop.

Rules: students see only their own rows; reviewers and course leads see rows in the cohorts they hold in `staff_cohorts`, plus any single item assigned to them for review; admins see all rows, may verify, and every such action is audited; funders see no raw rows and read only from pre-aggregated views; a missing policy means no access. A classmate may read an artifact and add peer feedback only while `peer_review_enabled` is true and both are enrolled in the same cohort; only the course lead of that cohort or an admin sets the flag, and the change is audited. portfolios and `portfolio_items`: the student reads and writes their own; public pages read them through the publishing service only. `report_releases`: admins write; a funder reads only their own unrevoked rows. `audit_ip`: admins read; the erasure job deletes. `staff_cohorts`: a staff member reads their own rows; admins write.

**Added in v1.2.** `live_sessions` and `live_participants`: the host, the course leads assigned to the cohort, and admins write; cohort members read sessions they may join; a participant reads only their own participant row. `exercise_responses`: owner reads and writes; the host reads only aggregate progress through a view, and `snapshot_md` only where `snapshot_consent_at` is set. `projection_tokens`: host only. channels, `channel_members`, messages: a row is visible only to members of the channel; hidden messages are visible to moderators; students have no policy on staff channels, and a student-staff direct channel can be created only when `staff_cohorts` links that staff member to the student's cohort. `learning_*`: staff roles read published tracks; students and funders have no policy (404). `lesson_progress` and `quiz_attempts`: owner only; course leads and admins read the single view `v_mandatory_completion` (user, track, done yes or no). `ai_consents`: owner only. `service_principals`: admin only. Sandbox cohorts are excluded from every staff-facing aggregate by one shared predicate (`is_sandbox` = false), and a test fails if a new analytics query omits it.

### 4.5 Indexing Plan

| Table | Index | Serves |
|---|---|---|
| `review_items` | (decision NULLS FIRST, `submitted_at`) partial where `decided_at` IS NULL | The open queue |
| `review_items` | (`assignee_id`, `submitted_at`) | Reviewer workload |
| artifacts | (`owner_id`, status), (`enrollment_id`, status) | Evidence Board filters |
| `evidence_links` | (`outcome_id`) | Coverage grid |
| `workbook_versions` | (`section_id`, revision DESC) | History panel |
| comments | (`artifact_id`, `created_at`), (`section_id`, `created_at`) | Threads |
| sessions | (`user_id`), (`expires_at`) | Session list, cleanup |
| `audit_log` | (at), (`actor_id`, at), (`target_type`, `target_id`) | Admin viewer |
| enrollments | (`cohort_id`, health) | Cohort health counts |
| `staff_cohorts` | (`cohort_id`, role) | Staff access and queue visibility |
| `portfolio_items` | (`artifact_id`) | Removing an artifact from a portfolio |
| messages | (`channel_id`, `created_at` DESC) | Message list |
| `channel_members` | (`user_id`), (`channel_id`, `last_read_at`) | Unread counts, membership checks |
| `live_sessions` | (`cohort_id`, status, `starts_at`) | Live now and schedule |
| `exercise_responses` | (`exercise_id`, progress) | Host roster |
| `lesson_progress` | (`user_id`), (`lesson_id`, `completed_at`) | Resume and mandatory completion |
| `teaching_resources` | (`module_id`), (`live_session_id`) | Resources for a module or session |

Any query that takes over 100 ms in staging gets EXPLAIN ANALYZE reviewed before release.

### 4.6 Migration Policy

1. **Every schema change is a numbered SQL migration pair** in `db/migrations/`, for example 0007_add_review_assignee.up.sql and .down.sql. Hand-editing a live database is forbidden.
2. **Expand, then contract.** Releases never break the version still running. Add the new column or table first (expand), deploy code that writes both, backfill, switch reads, and remove the old structure in a later release (contract).
3. **CI runs the full chain** on an empty database, then up, down, up again, on every pull request. A migration that cannot reverse must say so in its header and needs CTO sign-off.
4. **Backup before migrate.** The deploy pipeline takes a snapshot or `pg_dump` before running migrations against staging and production.
5. **Migrations run as a separate pipeline step** with an admin database role, never at API start-up. The API runs with a limited role.
6. **Large data changes** run as batched, resumable jobs, not inside one long transaction.
7. **Seeds.** `seeds/reference.sql` (the six courses, roles, settings) is idempotent and runs in every environment. `seeds/sandbox.sql` (the practice cohort, flagged `is_sandbox`) also runs in every environment, including production. `seeds/demo.sql` (demo cohort, sample evidence) runs only in development and staging.
8. **Production data never goes to development.** If a bug needs real data, use an anonymised export created by a reviewed script.
9. **v1.2 seeds.** `seeds/reference.sql` adds the default settings keys above (all features default to the values shown) and no AI rows. `seeds/demo.sql` adds one scheduled and one ended Live Session with an exercise and slides, a staff-only channel and a cohort channel with realistic Rwandan content (only if ADR-009 is Accepted), and three starter staff tracks ("Giving feedback that helps", "Using the review queue", and "Protecting student data"; only the last is mandatory). `seeds/sandbox.sql` adds the practice cohort of synthetic students. Sandbox rows ship to production, flagged and filtered out of every real figure. Demo rows never reach production.

### 4.7 Free-Tier Database Constraints

- Use the provider's **pooled connection string** for the API (PgBouncer); free tiers allow very few direct connections. Set the API pool maximum to 5.
- Storage allowances are small. Keep blobs out of Postgres, prune `writing_events` and old `workbook_versions` by a retention job: keep every version for 30 days, then one snapshot per day, and never prune a version whose `retained_reason` is set (submitted, verified, or published).
- Free databases can suspend when idle. The API retries the first connection with backoff and the health endpoint reports db: waking.
- While the platform holds test data only, take an off-site `pg_dump` weekly; from the first day with real data, take it every night and keep each dump for 30 days (GitHub Actions to a private R2 bucket, encrypted with age). Free-tier backups are not a safety plan.
- Live frames and presence are held in API memory, not in the database. Messages are the only high-volume table added in v1.2; the retention job prunes them by channel retention, and message bodies are limited to 4,000 characters.

## Part 5. Security Design

### 5.1 Assets and Threats

| Asset | Main threats | Primary controls |
|---|---|---|
| Student personal data and unpublished research | Account takeover, broken access control, data leak | MFA for staff, RLS, signed URLs, audit |
| Verification records and grades | Tampering, forged approvals | Append-only audit, locked verified versions, server-side authorisation |
| Staff and admin accounts | Phishing, credential stuffing | Mandatory MFA, breached-password check, rate limits |
| Uploaded files | Malware, oversized or hostile files, stored XSS | Type allow-list, scanning, separate origin, no inline serving |
| Workbook HTML | XSS | Sanitise on write and render, strict CSP |
| Public portfolios | Information disclosure, enumeration | Allow-listed fields, unguessable tokens, revocation |
| Secrets and infrastructure | Leaked keys, supply chain attack | Secret scanning, least privilege, pinned dependencies |
| Live projection stream | Wrong person shown, private content leaked to a projector, stale code left active | Opt-in sharing, only the spotlighted participant streams, shared-surface allow-list, view-only revocable code, banner, instant stop |
| Team Chat | Harassment, cross-cohort messaging, data leak, hostile attachments | Membership-only access (RLS), reporting and moderation, upload rules, rate limits, retention |
| AI seam | Data sent to a third party without consent; AI making staff decisions | Disabled adapter, no egress, consent flags, no AI permission on decisions, audit |
| Staff learning records | Use of scores to rank or discipline staff | Learner-only scores, aggregate completion for mandatory tracks only, no join to performance reports |

### 5.2 Authentication

- **Passwords:** minimum 12 characters, no composition rules, no forced periodic change (NIST SP 800-63B). Checked against the Have I Been Pwned range API (k-anonymity) on set and change. Hashed with Argon2id (start at memory 19 MiB, 2 iterations, parallelism 1; tune upward on the production host until hashing takes 200 to 400 ms).
- **MFA:** TOTP with ten single-use recovery codes, stored hashed. Mandatory for reviewer, course lead, admin; **[Provisional: awaiting Leandre / CTO]** optional but encouraged for students. A staff account cannot open any staff page or endpoint until enrolment is complete. The TOTP secret is stored encrypted with a key held outside the database.
- **Sessions:** random 256-bit token in a cookie named `__Host-rcil_session` with HttpOnly; Secure; SameSite=Lax; Path=/. Only the SHA-256 hash of the token is stored. Staff: 30 minutes idle, 12 hours absolute. Students: 7 days sliding, 30 days absolute. Rotate on sign-in, privilege change, and password change; revoke all on password reset.
- **Lockout:** 5 failures in 15 minutes locks the account for 15 minutes, doubling on repeat, with an email to the user. Responses never reveal whether an email exists.
- **Invitations and resets:** single-use tokens, 256-bit, stored hashed, valid 48 hours (invitation) or 30 minutes (reset). Accepting the emailed invitation sets `email_verified_at`. A changed address is verified again with a 30-minute single-use link before it replaces the old one.

### 5.3 Authorisation

Three layers must all agree: route guard (role), object check in the service (ownership or assignment), and RLS in the database.

| Capability | Student | Reviewer | Course lead | Admin | Funder |
|---|---|---|---|---|---|
| Read and edit own workbook | Yes | No | No | No | No |
| Read student workbook (assigned cohort, or a section assigned for review) | No | Read, comment | Read, comment | Read | No |
| Upload evidence | Own | No | No | No | No |
| Verify, request revision (assigned cohort or assigned item) | No | Yes | Yes | Yes, any item, audited | No |
| Enable peer review on a draft | No | No | Own cohorts | Yes | No |
| Give peer feedback | Classmate's draft, only while enabled | No | No | No | No |
| Assign reviews | No | No | Own cohorts | Yes | No |
| Assign staff to a cohort | No | No | No | Yes | No |
| Edit courses and rubrics | No | No | Own course | Yes | No |
| Approve publication | No | No (never) | Own cohorts | Yes | No |
| Show a verified artifact on a portfolio | Own, with consent | No | No | No | No |
| Manage users and roles | No | No | No | Yes | No |
| View audit log | No | No | No | Yes | No |
| View aggregate impact | No | Yes | Yes | Yes | Yes |
| Generate reports | No | No | Own cohorts | Any | No |
| Release a report to a funder | No | No | No | Yes | No |
| Download reports | No | No | Own cohorts | Any | Only those released to them |
| Host a live session | No | Yes | Yes | Yes | No |
| Join a live session | Own cohort | Yes | Yes | Yes | No |
| Spotlight and project | No | Host only | Host only | Host only | No |
| Use chat (own channels; if ADR-009 is Accepted) | Yes, own cohort and staff assigned to it | Yes | Yes | Yes | No |
| Hide chat messages | No | No | Yes | Yes | No |
| Use the Staff Learning Space | No (404) | Yes | Yes | Yes | No (404) |
| Author tracks and lessons | No | No | Own tracks | Yes | No |
| See mandatory-track completion | No | Own only | Own cohort staff | All staff | No |
| Enable an AI capability | No | No | No | Yes (off by default) | No |

Notes. "Assigned cohort" and "own cohorts" mean a row in `staff_cohorts`. An individual review assignment gives access to that item only. A person with several roles uses the rights of the role that allows the action; holding the reviewer role never allows approval of a publication. The rows for portfolios and reports are provisional. **[Provisional: awaiting Leandre / CTO]**

Permissions are defined once in `packages/shared/permissions.ts` and used by the API guards and the interface. Every endpoint has an automated test proving that each role without permission receives 403 and that a user from another cohort receives 404.

### 5.4 Application Security Controls

| Area | Control |
|---|---|
| Input | Zod validation of every body, query, and parameter; unknown fields rejected; maximum body size per route |
| SQL | Parameterised queries only through Kysely; string-built SQL is a failing lint rule |
| XSS | Workbook HTML sanitised with an allow-list (sanitize-html) on write and again on render; no dangerouslySetInnerHTML except through one audited component |
| CSP | default-src 'self'; scripts by nonce only; connect-src 'self' plus the object-storage origin (for direct uploads and PDF viewing); img-src 'self' data: blob: plus the object-storage origin (for signed image links); frame-ancestors 'none'; object-src 'none'; report-only for one week before enforcing. The storage origin is one exact address from `STORAGE_ORIGIN`, never a wildcard. The bucket's own CORS rule allows only the app's address |
| Headers | HSTS (2 years, preload), X-Content-Type-Options: nosniff, Referrer-Policy: strict-origin-when-cross-origin, Permissions-Policy denying camera, microphone, and geolocation by default |
| CSRF | SameSite cookies plus a per-session CSRF token header on every state-changing request, plus Origin check |
| CORS | No wildcard. Same-origin by design; allow-list only for the public API if ever needed |
| SSRF | No user-supplied URLs fetched server-side; link previews, if added, go through an allow-listed fetcher |
| Rate limiting | Per account first: sign-in 10 per 15 minutes; reset 5 per hour; upload slots 60 per hour; chat messages 30 per minute; live state frames 120 per minute; event-stream connections 3 per user. Per IP address, sized for 60 participants and 15 staff behind one address: sign-in 300 per 15 minutes; event streams 225; public pages 600 per minute. Limits are settings, so they can be raised for a larger class |
| Errors | Generic messages to users; details only in logs with traceId |
| Clickjacking | frame-ancestors 'none' and X-Frame-Options: DENY |
| Live and chat | Subscriptions authorised at connect and on every event, membership re-checked at most every 60 s and on removal; projection tokens 128-bit, hashed, view-only, expire with the session; message bodies plain text with a Markdown subset, sanitised on write and render; no link unfurling; frames limited to 64 KB and to the exercise surface; event streams use the app's own origin |
| AI seam | `AI_ENABLED` false in every environment; egress allow-list contains no AI host; no endpoint other than status; no permission for AI principals on decisions |

### 5.5 File Upload Security

1. Allow-list by extension **and** by content; the two must agree. Binary types (XLSX, PDF, DOCX, PPTX, PNG, JPG, HEIC, ZIP) are checked by magic bytes. Text types (CSV, R, RMD, TXT, MD) have no magic bytes, so they must be valid UTF-8 with no NUL bytes or binary content. SVG, HTML, JS, EXE, and archives with nested executables are rejected.
2. Files are stored under random UUID keys, never user-supplied names. The original name is metadata only and is sanitised on display.
3. The bucket is private. Downloads use signed URLs that expire in 5 minutes. Non-image files are served with Content-Disposition: attachment.
4. ZIP files: limit entries (200), total expanded size (200 MB), and depth; reject path traversal names.
5. Images are re-encoded on ingest to strip EXIF. GPS data is kept only when the student opted in (NFR-CMP-004).
6. Files stay uploading or quarantined and are invisible to staff until scanning passes. The scanner is ClamAV, run on a small paid worker inside our own hosting. **[Provisional: awaiting Leandre / CTO (cost)]** It also runs in the local and CI containers, so the scan step is tested from Phase 1. Staging has no scanner on the free plan, shows a "Test data only" notice, and accepts test data only. In production, upload slots are refused while `CLAMAV_HOST` is not set or the scanner does not answer.
7. **Teaching resources and chat attachments** use the same allow-list, content check, random keys, private bucket, and signed URLs. Staff resources may be up to 50 MB (configurable). PPTX is accepted; macro-enabled formats are rejected; nothing is ever executed on the server. When the conversion worker is introduced, conversion runs in a sandboxed container with no network access and a time limit.

### 5.6 Supply Chain and Pipeline Security

- Lockfile committed; pnpm install `--frozen-lockfile` in CI.
- Dependabot or Renovate weekly; security updates merged within 7 days (critical within 48 hours).
- CI runs: pnpm audit, CodeQL, gitleaks secret scan, Trivy on the container image, and a licence check.
- GitHub Actions are pinned by commit SHA. Workflows use the least permissive token scope.
- Branch protection on main: pull request required, one review, all checks green, signed commits, no force push.
- Production secrets are available only to the deploy environment, never to pull-request builds from forks.
- An SBOM (CycloneDX) is generated on each release.

### 5.7 Secrets and Configuration

- No secrets in the repository, container images, or client bundles. Only variables prefixed `NEXT_PUBLIC_` reach the browser, and only non-sensitive ones.
- Separate credentials per environment. Database roles: migrator (DDL), app (limited, RLS applies), readonly (reporting).
- Rotation schedule: session and encryption keys yearly, API keys every 6 months, immediately on any suspected exposure. Encryption key IDs are stored with ciphertext so keys can rotate without downtime.

### 5.8 Logging, Audit, and Monitoring

- Logs are structured JSON with traceId, userId (ID only), route, status, and duration. **Never** log passwords, tokens, cookies, full request bodies, or file contents. The audit log records: sign-in, sign-out, failed sign-in, MFA changes, role changes, invitations, verification decisions, publication approvals, exports, deletions, setting changes, and any access by staff to a student workbook outside their assigned cohort; verification by an administrator; staff assignment to cohorts; peer review being enabled; report releases; portfolio links created or revoked; live session start, end, spotlight changes, projection code issue and revoke; chat channel membership changes, message reports, and message hides; mandatory-track completion views by admins; enabling or disabling any AI capability and every AI request (none in v1.x).
- The audit log stores IDs only. IP addresses go to `audit_ip`, which the erasure job can delete. **[Provisional: awaiting CTO with legal counsel]**
- Alerts: spike in 401 or 403; spike in 5xx; queue age above 4 hours; SLA breach count; failed backups; certificate expiry; error budget burn.

### 5.9 Privacy Engineering

- Collect only what the SRS needs: name, email, cohort, work product. No national ID numbers, no phone numbers in v1.0.
- A consent record is created when a student first publishes, and again if visibility widens, for each artifact shown on a portfolio, and for keeping an anonymised copy.
- Data subject tools: export (JSON and files as ZIP) and erasure or anonymisation through the admin console, with an audit entry.
- **Erasure and published work.** When a student is erased, published papers and the portfolio are taken offline within 60 seconds and their files are deleted. A paper stays online only if `keep_anonymised_copy` was chosen, with consent, at publishing. In that copy the author becomes "Former RCIL trainee", the verification stamp stays, and an administrator checks the text for identifying details before it goes back online. **[Provisional: awaiting CTO with legal counsel]**
- **What erasure leaves behind.** Audit entries remain for 7 years with IDs only, and backups up to 30 days old expire on their own. Both are exempt from the erasure test. The erasure job deletes the user's sessions and `audit_ip` rows. If a backup is restored, erasures made since that backup are run again.
- Legal review (OI-01) must confirm obligations under Rwanda's Law No. 058/2021, including any registration, data-location, and breach-notification duties. No real personal data is used until counsel confirms the hosting location and any registration (NFR-CMP-006). **[Provisional: awaiting CTO with legal counsel]**
- Live sharing is opt-in per session and recorded; the first name is shown only with its own agreement; the student can stop at any moment; nothing is recorded as video; snapshots need host and student agreement. Chat retention is defined and enforced, and messages are exported and anonymised with the user. AI-processing consent is recorded per user and defaults to off. Staff Learning Space records are private to the learner except mandatory-track completion.

### 5.10 Incident Response

| Severity | Example | Response time | Actions |
|---|---|---|---|
| S1 | Confirmed data exposure, account takeover at scale | Immediate | Contain (revoke sessions, rotate keys, disable feature), preserve logs, notify the CTO, decide on notification to users and the regulator as required by law |
| S2 | Vulnerability with credible exploit path; service down over 1 hour | 4 hours | Patch or mitigate, verify, post-incident review |
| S3 | Vulnerability with no known exploit; degraded feature | 3 working days | Fix in the next release |

Every S1 and S2 ends with a written blameless review in `docs/incidents/` within five working days.

### 5.11 AI Readiness Guardrails

The platform is made ready for AI, not made to use it. Guardrails that hold from day one:

1. **One door.** All AI calls pass through AiGateway. Code outside `apps/api/src/ai` that imports an AI SDK or calls an AI host fails a lint rule and the egress test.
2. **Off by default, per capability.** ai.enabled and each capability flag are false in every environment. Only an administrator can change them, with an audit entry, and only after an approved change request.
3. **Consent before content.** Content is sent only if the user's `ai_opt_in` is true and, for artifacts, `ai_processing_allowed` is true. Revocation takes effect on the next request.
4. **Humans decide.** No AI principal has permission to verify, request revision, approve, publish, or message students. Verification stays a human staff action (FR-AIR-004).
5. **Label and trace.** AI-authored content carries `authored_by` and a visible label. Each request is audited with actor, scope, model, and purpose, and is rate-limited and cost-capped.
6. **Minimise.** Identifiers are removed from content before it leaves the platform; no student data is used to train a third-party model.
7. **Registration and identity.** The identity module models service principals so an AI agent could be registered with narrow scopes and revocable credentials; none exist and no endpoint creates one in v1.x.

## Part 6. Testing Strategy

### 6.1 Approach

Testing is built into every pull request, not saved for the end. A requirement is not done until its test exists (SRS section 7, acceptance rule). The mix favours fast tests at the bottom and a small number of high-value end-to-end journeys at the top.

| Level | Tooling | What it proves | Target |
|---|---|---|---|
| Static analysis | TypeScript strict, ESLint (security plugin), Prettier, knip for dead code | Code is typed, consistent, and free of known bad patterns | Zero errors |
| Unit | Vitest | Business rules: cohort health, SLA clock, word and pace counting, permissions, status transitions | 80% lines on business logic; 100% of critical paths (auth, access control, review, publish), including permissions and status machines (NFR-MNT-001) |
| Component | Vitest + Testing Library + Storybook interaction tests | Each design-system component renders, responds to keyboard, and exposes the right roles | Every component in `packages/ui` |
| Integration (API) | Vitest + Supertest + Testcontainers (real PostgreSQL 16, real migrations) | Endpoints, transactions, RLS, jobs, email outbox | Every endpoint, every role |
| Contract | OpenAPI spec as source; Schemathesis fuzzing against it | API behaves as documented, including for malformed input | No contract violations |
| End-to-end | Playwright (Chromium, Firefox, WebKit, mobile viewports) | Complete user journeys through the real interface | Critical journeys below pass on all three engines |
| Accessibility | axe-core in Playwright and Storybook; manual passes with NVDA and VoiceOver | WCAG 2.2 AA | Zero serious or critical axe findings; manual pass before pilot |
| Visual regression | Playwright screenshots on key screens, light and dark | No accidental design drift | Reviewed diffs only |
| Performance | Lighthouse CI budgets; k6 load tests | Speed and capacity targets in NFR-PERF | See 6.4 |
| Security | Authorisation matrix tests, CodeQL, ZAP baseline and authenticated scan, dependency and container scans, independent penetration test | NFR-SEC | No open high or critical findings |
| Migration | CI up, down, up on empty database; upgrade test from previous release snapshot | Schema changes are safe and reversible | Every migration |
| Resilience | Offline and reconnect scenarios; cold-start of API and database; job retry and dead-letter | NFR-REL-004, NFR-REL-005 | Scripted scenarios pass |
| Recovery | Backup restore drill into a scratch database | RPO and RTO are real | Monthly, logged |
| User acceptance | Scripted sessions with real students and staff | The product fits the work | Pilot sign-off |

### 6.2 Critical End-to-End Journeys

Each journey is automated and runs on every merge to main and nightly against staging.

| # | Journey | Covers |
|---|---|---|
| J1 | Accepting the emailed invitation and setting a password (which verifies the email address), first sign-in, accept privacy notice; a later change of address must be verified again | AUTH-002 to 004, NFR-CMP-001 |
| J2 | Reviewer, course lead, and admin each sign in with MFA enrolment; none of the three can reach a staff page or endpoint without MFA | AUTH-005 |
| J3 | Student opens workbook, types 500 words, sees autosave, reloads, content intact, word count correct | WBK-002, 004 |
| J4 | Student goes offline mid-edit, keeps typing, reconnects, content syncs with no loss | WBK-010, NFR-REL-004 |
| J5 | Two-device edit conflict shows the merge dialog and loses nothing | WBK-003, 2.2 flow A |
| J6 | Student uploads CSV and photo, tags outcomes, sees coverage update; a disallowed file is rejected | EVD-001 to 006 |
| J7 | Student submits evidence; reviewer sees it in the queue, requests revision with a prompt; student replies and resubmits | REV-001 to 003, FDB-001 to 004 |
| J8 | Reviewer verifies; outcome and milestone in that course update; SLA turnaround recorded; student notified; the celebration shows. An admin can also verify, with an audit entry | REV-006, MIL-001, MIL-002, ENG-003 |
| J9 | Course lead reassigns a review; assignee shown; load updates | REV-005 |
| J10 | Cohort Health Monitor shows 18 on track, 3 needing conversation, and 0 at risk for the demo cohort of 21, and one student in each class for the 3 test fixtures; a flagged student shows the reason; an evidence upload counts as activity | ANL-001, 2.4 |
| J11 | Admin builds a course version, publishes, existing students stay on the old version | ADM-001, 002 |
| J12 | Student completes all required outcomes in the course, promotes, a reviewer is refused approval, course lead approves, student consents, public link works, revoking it returns 404 | PUB-001 to 003, PUB-005 |
| J13 | Funder sees aggregates and approved portfolios only; direct URL to a raw draft returns 404 | PUB-008 |
| J14 | Access control sweep: every role against every protected route and API; cross-cohort access denied | NFR-SEC-002 |
| J15 | Admin exports a user's data and erases a user; the audit entries exist and hold IDs only; the user's `audit_ip` rows are gone | ADM-005, 007, NFR-CMP-002 |
| J16 | Calm mode, Reduce effects, and Data-saver switch off ambient animation, confetti, parallax, blur, and automatic image loading; solid surfaces keep contrast | ENG-004, ENG-010, NFR-USE-006 |
| J17 | Installed PWA opens the offline shell and the local workbook with no connection | ENG-007 |
| J18 | Host starts a session; a student taps Share and is spotlighted; the Projection View shows the exercise text within 2 s under an anonymous label; the first name appears only when the student ticked "Show my first name"; Stop sharing removes it at once; sharing never starts without the tap | LIV-003 to 006, NFR-PERF-006, NFR-CMP-005 |
| J19 | Projection code is view-only, expires at session end, and can be revoked; a student from another cohort cannot join or subscribe; removal from a cohort ends the stream within 60 s | LIV-002, 012, NFR-SEC-009 |
| J20 | Chat: members see only their channels; a student cannot message anyone outside their cohort and the staff assigned to it, and unassigned staff cannot open a direct channel with them; a staff-only channel is invisible to students; report and hide work; a disallowed attachment is rejected (only if ADR-009 is Accepted) | CHT-001, 002, 004, 005 |
| J21 | Staff Learning Space returns 404 to student and funder; a reviewer completes a mandatory track; a course lead sees completion only; sandbox work never appears in queues, analytics, or exports | SLS-001, 003, 006, 007 |
| J22 | Interaction conformance: one primary action on sign-in and key screens, action labels match the table in 3.13, every control shows all five states and focus, targets are at least 48 px on touch, bottom nav bounces and degrades under reduced motion | UI-10 to 14, NFR-USE-007 |
| J23 | AI seam: with `AI_ENABLED` false every AI capability returns `AI_DISABLED`, no outbound request to any AI host occurs, and no endpoint can create a service principal | AIR-001, 002, 005, 006 |
| J24 | With the CSP enforced, a file uploads straight to object storage and the signed image and PDF show; a request to any other outside address is blocked | EVD-001, EVD-013, NFR-SEC-003, 008 |
| J25 | A reviewer assigned to cohort A sees only cohort A; a review from cohort B assigned to them opens that item and nothing else; removing the assignment removes the access | AUTH-011, WBK-009, NFR-SEC-002 |
| J26 | A classmate cannot open a draft until the course lead enables peer review for it; feedback then sets Peer Reviewed; turning it off closes access | FDB-005 |
| J27 | A student adds a new version of a verified artifact; the outcome stays verified on the old version; it moves to the new version only when that is verified; the old version cannot be edited or deleted | EVD-009, 010 |
| J28 | The portfolio opens only through its random link; papers are listed by default; a verified artifact appears only after the student agrees; revoking returns 404 | PUB-004, 005, NFR-CMP-003 |
| J29 | A course lead can generate reports for their own cohorts only; a funder can download only a report released to them, and not after the release is withdrawn | PUB-007, 008 |
| J30 | Erasing a student takes their published work and portfolio offline; an anonymised copy stays only where it was chosen at publishing, and it holds no name | PUB-009, ADM-007 |

### 6.3 Security Test Plan

1. **Authorisation matrix tests**, generated from `permissions.ts`: for every endpoint and role, assert allowed or denied. A new endpoint without a matrix entry fails CI.
2. **RLS tests** that connect as the app role without the API layer and attempt cross-user reads and writes directly.
3. **Injection and XSS suites**: payload lists against every text field, workbook HTML, file names, and comment bodies; assert stored content is inert on render.
4. **Upload abuse**: mismatched extension and magic bytes, zip bombs, path traversal names, oversize, zero-byte, SVG with script. Text types: a CSV, R, RMD, TXT, or MD file with a NUL byte, invalid UTF-8, or binary content is rejected; a valid UTF-8 file with Kinyarwanda or French characters is accepted. Scanner: the EICAR test file is quarantined, and production refuses uploads while the scanner is unavailable.
5. **Session tests**: fixation, reuse after logout, reuse after password reset, cookie flags, CSRF token missing or wrong.
6. **Rate limit and lockout tests**, including 75 people signing in and holding event streams from one IP address without being blocked.
7. **ZAP** baseline on every merge; authenticated full scan weekly against staging.
8. **Independent penetration test** before the pilot **[Provisional: awaiting Leandre / CTO (cost)]** and after any major change, scope agreed in advance, findings tracked to closure.
9. **Live and chat suites.** A student cannot read another student's frames; frames from a non-spotlighted or non-sharing student are dropped; a frame over 64 KB is rejected; replayed or expired projection codes fail; stream subscription after removal is refused; message injection and XSS payloads are inert; rate limits trigger; cross-cohort channel access returns 404.
10. **AI seam suite.** Egress test proves no AI host can be reached; every AI route returns `AI_DISABLED`; the permissions matrix has no AI permission on decisions.
11. **Learning Space suite.** Student and funder access is denied at route, service, and RLS level; scores are not readable by course leads or admins; sandbox rows are excluded from every staff aggregate.

### 6.4 Performance and Load

- **Budgets (Lighthouse CI, mobile profile):** LCP under 2.5 s, CLS under 0.1, INP under 200 ms, student dashboard JS under 250 KB compressed. A budget breach fails the build.
- **k6 scenarios:** (a) 200 concurrent users browsing dashboards; (b) 60 students typing with autosave for 30 minutes; (c) 40 simultaneous uploads of 10 MB files; (d) 15 reviewers working the queue while 100 students submit; (e) one Live Session with 60 participants, one spotlighted at 1 update per second for 30 minutes, with Projection View latency measured; (f) 100 chat users sending 20 messages per minute across 10 channels for 30 minutes (only if chat is built). Scenarios (a), (b), (d), and (e) are also run with all clients behind one IP address.
- **Pass criteria:** API p95 under 400 ms reads and 800 ms writes, error rate under 0.5%, no request refused by a per-IP limit, no queue older than 5 minutes, database connections under 80% of the limit; Projection View update under 2 s at p95; chat delivery under 3 s at p95.

Load tests run against staging only, on the production-sized configuration, never against production.

### 6.5 CI Quality Gates

| Stage | Gate |
|---|---|
| Pull request | Lint, type check, unit, component, integration, migration chain, gitleaks, dependency audit, CodeQL, bundle-size check, Lighthouse CI, a11y on Storybook |
| Merge to main | All above plus Playwright journeys on three browser engines and ZAP baseline |
| Staging deploy | Smoke tests, contract fuzz, visual diff review |
| Production deploy | Manual approval by the CTO, pre-deploy backup, migration step, post-deploy smoke, automatic rollback if health check fails twice |

### 6.6 Test Data and Environments

- Factories (@faker-js/faker with fixed seeds) create users, cohorts, and work. No real student data in any non-production system.
- A demo seed provides one cohort of 21 students at varied stages (18 on track, 3 needing conversation, 0 at risk, to match the brief), 3 test fixtures in a cohort of their own (one per health class), 4 reviewers, and sample CSV, R, and photo artifacts.
- Email in test environments goes to a catch-all inbox, never to real addresses.

### 6.7 Defect Severity and Exit Criteria

| Severity | Definition | Rule |
|---|---|---|
| Critical | Data loss, security breach, system unusable | Blocks release; fix immediately |
| High | Core requirement fails with no workaround | Blocks release |
| Medium | Requirement partly fails, workaround exists | Fix before pilot or document with sign-off |
| Low | Cosmetic or minor | Backlog |

**SLA clock test cases.** **[Provisional: awaiting course leads]** The clock counts elapsed hours in UTC and stops at the first staff response.

| Case | Setting | Expected |
|---|---|---|
| Submitted Monday 10:00, answered Tuesday 09:00 | Pause off | 23 hours, on time |
| Submitted Friday 16:00, answered Monday 09:00 | Pause off (default) | 65 hours, late |
| Same submission and answer | Pause on | 17 hours, on time; the report carries the label "Weekends not counted" |
| Submitted Saturday 12:00, answered Monday 08:00 | Pause on | 8 hours, counted from Monday 00:00 CAT |
| No response after 19 hours 12 minutes | Pause off | Flagged as at SLA risk (80% of 24 hours) |
| Revision requested, then resubmitted | Either | First clock stopped; the resubmission starts a new clock |

A weekend runs from Saturday 00:00 to Monday 00:00 CAT.

**Release exit:** every Must requirement in the phase passes; zero critical or high defects; all quality gates green; accessibility audit clean; security checklist (Part 12) complete.

### 6.8 User Acceptance Testing

Two scripted rounds. Round 1, in staging with test data only: five students and three staff, observed, tasks timed against NFR-USE-002. Round 2, the pilot, in production after the API and database are on paid plans: **[Provisional: awaiting Leandre / CTO (cost)]** a full pilot cohort for two weeks with a daily feedback form and a triage meeting. Findings are logged with a requirement ID where applicable. The CTO signs the UAT report before general use.

## Part 7. Hosting, Environments, CI/CD, and Operations

### 7.1 Environments

| Environment | Purpose | Web | API | Database | Storage |
|---|---|---|---|---|---|
| Local | Development | next dev | nest start in Docker compose | Postgres container | MinIO container |
| Preview | One per pull request | Vercel preview URL | Shared staging API | Neon branch per PR (or shared staging DB) | Staging bucket, prefixed |
| Staging | Full dress rehearsal, UAT round 1, load tests; test data only, always | Vercel (separate project) | Render service studio-api-staging | Own Neon project | Own bucket |
| Production | Live, including the pilot. Real data only after the API and database are on paid plans | Vercel (production project) | Render service studio-api-prod | Own Neon project | Own bucket |

Staging and production never share a database, bucket, credentials, or email domain settings.

### 7.2 Regions

Students and staff are in Rwanda. Choose the nearest regions that each free plan offers and keep the API and the database in the **same** region to avoid cross-region latency: API on Render in Frankfurt, Neon on AWS Frankfurt, R2 with the Eastern Europe location hint, Vercel functions pinned to the closest available region. Record the actual choices in `docs/infra.md`. **The region is not final until OI-01 is answered.** **[Provisional: awaiting CTO with legal counsel]** No real personal data is used in any environment until legal counsel confirms the hosting location and any registration. A non-authoritative summary of Law No. 058/2021 by DLA Piper (dlapiperdataprotection.com, Rwanda) says personal data may be stored outside Rwanda only with a valid registration certificate; counsel must confirm.

**Fallback.** Frankfurt stays the plan, with test data only. If counsel does not accept it, move the API, database, and storage to a location counsel accepts before any real data is entered. The containerised API (NFR-MNT-003), standard PostgreSQL, and S3-compatible storage make this a change of configuration plus a copy of data. The build agent does not choose the fallback location.

### 7.3 Vercel (web)

- Framework preset Next.js; root directory `apps/web`; Node 22.
- `vercel.json` rewrites `/api/v1/:path*` to the Render API URL, so the browser sees one origin.
- Security headers are set in next.config.ts (see 5.4).
- Environment variables are set per environment in the Vercel dashboard: `API_ORIGIN`, `NEXT_PUBLIC_APP_URL`, `STORAGE_ORIGIN` (for the CSP), `SENTRY_DSN`. No secrets reach the client.
- Production deployments only from tagged releases on main; previews from pull requests; protected previews so staging data is not public.

### 7.4 Render (API)

- A `render.yaml` Blueprint defines the service so it can be recreated from the repository.
- Docker build, multi-stage, non-root; health check path `/healthz` (returns process and database status, never secrets).
- Environment variables are grouped as: `DATABASE_URL` (pooled), `DATABASE_URL_MIGRATOR` (pipeline only), `SESSION_SECRET`, `ENCRYPTION_KEYS`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `RESEND_API_KEY`, `APP_ORIGIN`, `SENTRY_DSN`, `CLAMAV_HOST` (empty until the paid worker runs), `LOG_LEVEL`, plus the v1.2 feature settings `LIVE_ENABLED`, `CHAT_ENABLED`, `AI_ENABLED` (false), `RESOURCE_MAX_MB_STAFF`, `DOC_CONVERSION` (off or on), and `SSE_MAX_CONN_PER_USER`.
- **Free-plan sleep.** Free web services spin down after a period without traffic and take tens of seconds to wake. Mitigations: (1) a scheduled health ping every 10 minutes during working hours (06:00 to 20:00 CAT) from GitHub Actions or UptimeRobot, noting the monthly free-hour allowance; (2) the client shows a friendly "Waking the studio, this takes a few seconds" state and retries; (3) writes are never lost because of the local-first editor. This is a testing-phase compromise, not a production design.
- The job runner starts in the API process on the free plan and is disabled by a flag (`RUN_JOBS`=false) when the dedicated worker is introduced.
- **Live sessions and the free plan.** Open event streams count as traffic and keep the service awake while a session runs, but a session that starts cold must not surprise the class: schedule an extra keep-alive ping 15 minutes before every scheduled session, and rehearse the venue connection first (OI-09). Verify in `docs/vendor-limits.md` the maximum simultaneous connections and request duration of the Render free plan before Phase 2. If streaming is blocked, clients fall back to polling. Shared writing needs about 0.5 Mbit/s each way at the 64 KB per second cap, plus slides (OI-09).

### 7.5 Source Control and Pipeline

- Trunk-based development: short-lived branches named feat/, fix/, chore/, merged by squash after review.
- Conventional Commits; semantic versions tagged vMAJOR.MINOR.PATCH; a changelog is generated at release.
- Every pull request must reference a requirement ID or an ADR.
- GitHub Actions workflows: `ci.yml` (quality gates), `deploy-staging.yml` (on merge), `deploy-prod.yml` (on tag, manual approval), `nightly.yml` (E2E, ZAP, dependency scan), `backup.yml` (off-site dump: weekly with test data only, every night from the first day with real data), `keepalive.yml` (free phase only).
- Deployment order: pre-deploy backup, run migrations, deploy API, wait for health, deploy web, smoke test. Rollback: redeploy the previous image and web build; run the matching down migration only if the schema change is not backwards compatible (the expand and contract rule makes this rare).

### 7.6 Observability and Service Levels

| Indicator (SLI) | Objective (SLO) | Source |
|---|---|---|
| Availability of `/healthz` and sign-in | 99.5% monthly inside the 06:00 to 20:00 CAT keep-alive window (free phase), 99.9% at all hours (paid phase) | Uptime monitor |
| API latency p95 | Under 400 ms reads, 800 ms writes | API metrics |
| Autosave success | 99.9% of saves succeed on first or second try | Client and API events |
| Review turnaround | Average under 24 elapsed hours (business target). If `sla.pause_weekends` is on, every report that uses it is labelled "Weekends not counted" **[Provisional: awaiting course leads]** | Database |
| Job freshness | 99% of jobs finish within 5 minutes | Job table |
| Projection View update | Under 2 s at p95 with 60 participants | Client and API events |
| Chat delivery | Under 3 s at p95 | Client and API events |

Sentry captures errors with release tags and source maps. Logs ship to the host's log drain; a log search is available to the CTO. A public or internal status note is kept for planned maintenance.

### 7.7 Backup and Disaster Recovery

| Item | Free phase (test data only) | Paid phase (pilot onwards, real data) |
|---|---|---|
| Database | Provider point-in-time window (as available) plus weekly encrypted `pg_dump` to R2 | Continuous backups with point-in-time recovery, plus an encrypted dump every night to a second provider, kept 30 days, from the first day with real data |
| Files | R2 bucket versioning enabled; monthly copy to a second bucket | Cross-region replication or scheduled sync |
| Configuration | `render.yaml`, `vercel.json`, and `docs/infra.md` in Git; secrets in a password manager vault with two holders | Same |
| Restore test | Monthly into a scratch database; result recorded | Monthly |
| RPO and RTO | No RPO, because test data can be seeded again; RTO 4 hours | At most 24 hours from the first day with real data, 1 hour with point-in-time recovery; RTO 4 hours |

If real data ever has to be stored before the paid plans are active, the nightly dump starts that same day. The runbook "restore from backup" covers the nightly dump, and a separate runbook covers running erasures again after a restore.

### 7.8 Moving from Free Tiers to Subscriptions

The move is planned now so it is routine later.

#### Triggers (any one starts the move):

- Pilot approved. The move is finished before the first real student is invited, because the pilot runs in production on paid plans. **[Provisional: awaiting Leandre / CTO (cost)]**
- Sleep or cold start complaints from staff or students.
- Database or storage above 70% of the free allowance.
- Need for point-in-time recovery, a worker process, or a 99.9% target.
- Free-tier terms change in a way that affects us.

#### Order of upgrade (cheapest, highest value first):

1. **API to an always-on paid Render instance.** Removes sleep. Configuration change only.
2. **Database to a paid plan** with longer backup retention and higher connection limits. Use dump and restore in a short maintenance window (announced 5 days ahead), verify row counts and checksums, switch `DATABASE_URL`, keep the old database read-only for 7 days.
3. **Dedicated background worker** (`RUN_JOBS`=false on the API) with ClamAV. Steps 1 to 3 are all needed before real student uploads. Introduce Redis only if queue load proves Postgres-backed jobs inadequate.
4. **Vercel Pro** if team features, higher limits, or commercial terms require it (check the current terms, which restrict commercial use on the free plan).
5. **Monitoring and mail upgrades** as volumes demand.
6. **Shared message bus** when more than one API instance runs: PostgreSQL LISTEN/NOTIFY first, managed Redis only if load proves it necessary. Live and chat use the same bus.
7. **Document conversion worker** (headless LibreOffice in a sandboxed container, no network) so PPTX becomes viewable PDF; set `DOC_CONVERSION`=on.

**Pre-move checklist:** latest backup verified; load test on the paid configuration in staging; rollback plan written; DNS TTL lowered 48 hours before; owner of each step named; post-move smoke test and a 24- hour watch.

**Cost control:** a monthly cost sheet in `docs/costs.md` lists each service, plan, current price (copied from the vendor page on the day), and usage. It also has a line for the malware-scanning worker and one for the penetration test. Budget alerts are set at every vendor that offers them.

### 7.9 Day-to-Day Operations

- **Release rhythm:** weekly production release (Tuesday), hotfixes on demand. No releases on Fridays or during cohort deadlines.
- **Maintenance window:** Sunday 02:00 to 04:00 CAT, announced in-app.
- **Support:** a shared inbox for staff and students; issues triaged against the severity table in 6.7; the CTO is the escalation point in v1.0.
- **Runbooks** in `docs/runbooks/`: API not responding, database unreachable, queue stuck, email not delivering, storage errors, malware scanner not responding, restore from backup, run erasures again after a restore, rotate secrets, revoke all sessions, take a student's publication offline.

## Part 8. API Specification Overview

The full OpenAPI 3.1 file is generated from the code and published at `/api/v1/openapi.json` (admin only in production). This table is the contract for the first build. All paths are under `/api/v1`. Unless stated, every endpoint requires a valid session and CSRF token on writes.

| Area | Method and path | Purpose | Roles |
|---|---|---|---|
| Auth | POST `/auth/login` | Email and password sign-in; returns MFA challenge if enrolled | Public |
| Auth | POST `/auth/mfa/verify` | Complete sign-in with TOTP or recovery code | Public (challenge) |
| Auth | POST `/auth/mfa/enroll`, POST `/auth/mfa/confirm` | Start and confirm TOTP enrolment | Any |
| Auth | POST `/auth/logout` | End session | Any |
| Auth | POST `/auth/password/forgot`, POST `/auth/password/reset` | Reset flow | Public |
| Auth | POST `/auth/invitations/accept` | Set password from invitation; this also verifies the email address | Public (token) |
| Auth | POST `/auth/email/verify` | Confirm a changed email address | Public (token) |
| Auth | GET `/auth/session` | Current user, roles, CSRF token | Any |
| Auth | GET `/auth/sessions`, DELETE `/auth/sessions/:id` | List and revoke sessions | Any (own) |
| Users | GET `/users`, POST `/users`, PATCH `/users/:id` | Manage users and roles | Admin |
| Users | POST `/users/bulk-invite` | CSV invitations | Admin |
| Users | POST `/users/:id/export`, DELETE `/users/:id` | Data export and erasure | Admin |
| Cohorts | GET `/cohorts`, POST `/cohorts`, PATCH `/cohorts/:id` | Cohort management | Course lead (own), Admin |
| Cohorts | GET `/cohorts/:id/staff`, PUT `/cohorts/:id/staff` | See and set the staff assigned to a cohort | Admin; course lead reads own |
| Courses | GET `/courses`, GET `/courses/:code` | Pathway and detail | Any |
| Courses | POST `/course-versions`, PATCH `/course-versions/:id`, POST `/course-versions/:id/publish` | Builder | Course lead (own), Admin |
| Courses | POST/PATCH/DELETE `/modules`, `/outcomes` | Module and outcome editing in draft versions | Course lead, Admin |
| Student | GET `/me/dashboard` | Next action, pathway, milestones, meters | Student |
| Workbook | GET `/workbooks/:id` | Workbook with sections | Owner, assigned staff |
| Workbook | PATCH `/workbooks/:id/sections/:sid` | Autosave with revision; 409 on conflict | Owner |
| Workbook | GET `/workbooks/:id/sections/:sid/versions`, POST .../restore | History | Owner |
| Workbook | POST `/workbooks/:id/heartbeat` | Active-time signal | Owner |
| Evidence | POST `/artifacts/upload-slot` | Validate and issue signed upload URL | Student |
| Evidence | POST `/artifacts/:id/confirm` | Confirm upload, enqueue scan | Student |
| Evidence | GET `/artifacts`, GET `/artifacts/:id` | List with filters; detail | Owner, assigned staff |
| Evidence | PUT `/artifacts/:id`, POST `/artifacts/:id/submit` | Add a new version; submit for review | Student |
| Evidence | PATCH `/artifacts/:id/peer-review` | Turn peer review on or off for one draft | Course lead (own cohorts), Admin |
| Evidence | GET `/artifacts/:id/download-url` | Short-lived signed link | Owner, assigned staff |
| Evidence | GET `/outcomes/coverage?enrollmentId=` | Coverage grid data | Owner, assigned staff |
| Review | GET `/review/queue` | Filtered, grouped queue, limited to assigned cohorts and assigned items | Reviewer, Course lead, Admin (all) |
| Review | POST `/review/items/:id/assign` | Assign or reassign | Course lead, Admin |
| Review | POST `/review/items/:id/decision` | verify, `request_revision`, feedback; revision requires a prompt | Reviewer, Course lead, Admin |
| Review | POST `/review/batch` | Apply a decision to many items | Reviewer, Course lead, Admin |
| Feedback | GET `/comments`, POST `/comments`, PATCH `/comments/:id` | Threads and state | Owner, assigned staff, classmate where peer review is enabled |
| Analytics | GET `/analytics/cohorts/:id/health` | Class counts with reasons | Staff, Funder (aggregate) |
| Analytics | GET `/analytics/turnaround`, `/output`, `/reviewers` | SLA, volume, load | Staff |
| Publishing | POST `/publications` | Promote; enqueues render | Student |
| Publishing | GET `/me/portfolio`, POST `/me/portfolio/link`, DELETE `/me/portfolio/link` | See the portfolio; create a new random link; revoke it | Student |
| Publishing | PUT `/me/portfolio/items/:artifactId`, DELETE `/me/portfolio/items/:artifactId` | Agree to show a verified artifact; withdraw it | Student |
| Publishing | POST `/publications/:id/approve` | Approve a paper; a reviewer is refused | Course lead (own cohorts), Admin |
| Publishing | PATCH `/publications/:id/visibility`, POST `/publications/:id/revoke` | Consent, visibility, and the anonymised-copy choice; take offline | Owner; Admin (revoke only) |
| Public | GET `/public/portfolios/:slug/:token`, GET `/public/papers/:token` | Published content only | Public |
| Reports | POST `/reports`, GET `/reports/:id` | Generate and download funder and accreditation reports | Admin (any), Course lead (own cohorts) |
| Reports | POST `/reports/:id/releases`, DELETE `/reports/:id/releases/:funderId` | Release a report to a funder; withdraw it | Admin |
| Reports | GET `/reports/released`, GET `/reports/:id` | List and download reports released to them | Funder |
| Notifications | GET `/notifications`, POST `/notifications/read`, PATCH `/notification-prefs` | Inbox and preferences | Any |
| Notifications | GET `/notifications/stream` | Server-Sent Events | Any |
| Platform | GET `/healthz`, GET `/readyz` | Liveness and readiness | Public (no detail) |
| Platform | GET `/audit`, GET/PATCH `/settings` | Audit viewer and settings | Admin |
| Resources | POST `/resources/upload-slot`, POST `/resources/:id/confirm` | Staff teaching-resource upload (same pipeline as evidence, up to 50 MB) | Reviewer, Course lead, Admin |
| Resources | GET `/resources?moduleId=&sessionId=`, GET `/resources/:id/download-url`, DELETE `/resources/:id` | List, signed download, remove | Owner, cohort students (read), staff |
| Live | GET `/live/sessions`, POST `/live/sessions`, PATCH `/live/sessions/:id` | List, create, edit sessions | Host roles; students read own cohort |
| Live | POST `/live/sessions/:id/start`, POST `/live/sessions/:id/end`, POST `/live/sessions/:id/mode` | Run the session and switch mode | Host |
| Live | POST `/live/sessions/:id/join`, POST `/live/sessions/:id/leave` | Join and leave | Cohort student, staff |
| Live | POST `/live/sessions/:id/share`, DELETE `/live/sessions/:id/share` | Start and stop sharing (consent, with the optional showName) | Participant (own) |
| Live | PUT `/live/sessions/:id/state` | Ephemeral exercise surface frame (64 KB max, 1 per second) | Spotlighted participant |
| Live | POST `/live/sessions/:id/spotlight`, POST `/live/sessions/:id/slide` | Choose participant; move slide | Host |
| Live | POST `/live/sessions/:id/exercises`, PATCH `/exercises/:id` | Publish and close an exercise | Host |
| Live | POST `/live/sessions/:id/projection-token`, DELETE `/live/projection-tokens/:id` | Issue and revoke a view-only code | Host |
| Live | GET `/live/projection/stream` | Projection event stream (code or host session) | Projection code, Host |
| Chat (only if ADR-009 is Accepted) | GET `/chat/channels`, POST `/chat/channels`, PATCH `/chat/channels/:id/members` | List, create, manage members | Member; staff create |
| Chat | GET `/chat/channels/:id/messages`, POST `/chat/channels/:id/messages`, POST `/chat/channels/:id/read` | Read, send, mark read | Member |
| Chat | POST `/chat/messages/:id/report`, POST `/chat/messages/:id/hide` | Report; hide | Member; Course lead, Admin |
| Learning | GET `/learning/tracks`, GET `/learning/tracks/:id`, GET `/learning/progress` | Browse and resume | Reviewer, Course lead, Admin |
| Learning | POST `/learning/lessons/:id/complete`, POST `/learning/quizzes/:id/attempt` | Mark complete; knowledge check | Staff (own) |
| Learning | POST/PATCH `/learning/tracks`, `/learning/lessons` | Authoring with versions | Course lead (own), Admin |
| Learning | GET `/learning/completion` | Mandatory-track completion only | Course lead, Admin |
| Learning | POST `/learning/sandbox/reset` | Reset practice cohort | Staff |
| AI (reserved) | GET `/ai/status`; PATCH `/settings` (ai.*) | Reports disabled; admin flag change under change control | Admin |
| Streams | GET `/notifications/stream` also carries chat and live events | One stream per user | Any |

**Standard error codes** (the code field): `AUTH_REQUIRED`, `AUTH_MFA_REQUIRED`, FORBIDDEN, `NOT_FOUND`, `VALIDATION_FAILED`, `CONFLICT_REVISION`, `RATE_LIMITED`, `FILE_REJECTED`, `PREREQUISITE_UNMET`, `ALREADY_VERIFIED_LOCKED`, INTERNAL. Added in v1.2: `LIVE_NOT_ACTIVE`, `SHARE_NOT_CONSENTED`, `FEATURE_DISABLED`, `AI_DISABLED`.

## Part 9. Requirements Traceability Matrix

The matrix below links each SRS group to the module that implements it, the screens that expose it, and the tests that prove it. The build maintains the full per-requirement version in `docs/rtm.csv`, generated from tags in test names such as [FR-REV-003]; CI fails if a Must requirement has no tagged test.

| SRS group | API module | Main screens | Proving tests |
|---|---|---|---|
| AUTH (001 to 011) | identity, enrollment | Sign-in, invitation, MFA, settings | J1, J2, J14, J25 (AUTH-011), session and lockout suites |
| STU | enrollment, analytics | `/studio` | J3, J8, dashboard component tests |
| WBK | workbook | `/studio/workbook/:id` | J3, J4, J5, sanitisation suite |
| EVD | evidence | `/studio/evidence` | J6, J24, J27, upload abuse suite |
| CRS, MIL | courses, enrollment | `/studio/courses/:code`, `/ops/builder` | J8, J11, milestone and prerequisite unit tests |
| FDB | feedback | Feedback pane, comments drawer | J7, J26 |
| REV | review | `/ops/queue` | J7, J8, J9, J25, SLA clock test cases (6.7) |
| ANL | analytics | `/ops`, `/ops/analytics` | J10, health-rule unit tests |
| ADM | courses, identity, audit, platform | `/admin/*`,`/ops/builder` | J11, J15, J30 |
| PUB (001 to 009) | publishing | `/studio/portfolio`, `/ops/publications`, `/ops/reports`, `/impact`, public pages | J12, J13, J28, J29, J30 (PUB-009) |
| NTF | notifications | Bell, inbox, preferences | J7, J8, email outbox tests |
| NFR-PERF | all | all | Lighthouse CI, k6 |
| NFR-SEC | all | all | Matrix, RLS, ZAP, penetration test |
| NFR-REL | platform | all | Resilience and recovery drills |
| NFR-USE | web | all | axe, manual a11y, UAT |
| NFR-CMP (001 to 006) | identity, publishing, live, platform | Privacy notice, consent steps, admin console | J1, J15, J18, J28, J30; signed record of counsel's confirmation for NFR-CMP-006 (go-live item 25) |
| ENG | engagement | `/studio`, `/studio/settings` | J8 and J12 (celebrations), J16, J17, streak and rest-week unit tests |
| LIV, EVD-011 to 013 | live, evidence | `/studio/live`, `/ops/live`, `/live/:id/projection` | J18, J19, J6, projection and upload suites |
| CHT | chat | `/studio/chat`, `/ops/chat` | J20, chat security suite (when enabled) |
| SLS | learning | `/ops/learn`, `/admin/learning` | J21, learning suite |
| AIR | ai, identity, platform | Settings (admin) | J23, egress test |
| UI-10 to UI-15, NFR-USE-007 | `packages/ui` | All screens | J22, Storybook interaction tests, visual regression |

## Part 10. Master AI Build Prompt

**Canonical prompt.** The complete build prompt is the separate file **RCIL-LS-PROMPT-003, Master Build Prompt v2.2**. It contains the full UI/UX system, scope, stack, data model, security, testing, hosting, and phases in one document. The condensed prompt below is kept for reference and for teams that want the backend rules alone.

**Order of precedence.** The SRS (RCIL-LS-SRS-001) decides behaviour. The TDB (RCIL-LS-TDB-002) decides implementation. The Master Build Prompt (RCIL-LS-PROMPT-003) decides visual design. If the SRS and the TDB disagree about behaviour, the question goes to change control (Appendix D) and is not guessed. **[Provisional: awaiting Leandre / CTO]**

This is the prompt to give to the AI coding agent (for example Claude Code or a similar tool) at the start of the project. Place the SRS and this blueprint in the repository under docs/ first, so the agent can read them. Replace nothing in the prompt except the bracketed items. The agent works under engineer review: every phase ends with a human check.

**ROLE** You are the lead engineer building the RCIL Learning Studio, an internal web platform for RCIL, from an empty repository to a production-ready system. You write production-quality TypeScript, you work in small verified steps, and you treat security, accessibility, and tests as part of every task, not as extras. The CTO, Izere Shema Leandre, reviews your work at the end of each phase.

**SOURCES OF TRUTH**

1. `docs/SRS.md` (RCIL-LS-SRS-001): what to build. Requirement IDs are binding.
2. `docs/TDB.md` (RCIL-LS-TDB-002): how to build it: architecture, stack, design system, schema, security, testing, hosting.

Read both completely before writing any code. The SRS decides behaviour, the TDB decides implementation, and the Master Build Prompt decides visual design. If the SRS and the TDB disagree about behaviour, stop and raise it through change control (TDB Appendix D). If something is ambiguous or missing, do not guess silently: state the assumption in the pull request description and in `docs/decisions.md`, choose the safest option, and continue. Ask me only when a wrong guess would be expensive to undo (data model, security, money).

**PRODUCT IN ONE PARAGRAPH** A dual-sided platform. Students (research trainees) write in a live workbook, upload evidence tagged to learning outcomes, receive feedback, and publish verified work as a research portfolio. Staff (reviewers, course leads, admins) verify evidence through an approval queue with turnaround tracking, monitor cohort health, build courses and rubrics, and export reports for funders. Six courses: RES 101, 202, 303, 404, 505, 606. Version 1.2 adds: a Live Studio that works as a learning studio and a presentation studio with a companion Projection View for a projector; staff teaching-resource and presentation upload; an in-platform Team Chat (built only if ADR-009 is Accepted); a staff-only Learning Space; and AI-ready extension points with no AI feature delivered.

STACK (fixed unless an ADR changes it) Monorepo with pnpm and Turborepo. `apps/web`: Next.js 15 App Router, React 19, TypeScript strict, Tailwind CSS 4, Radix primitives, TanStack Query, React Hook Form, Zod, TipTap, Motion. `apps/api`: Node 22, NestJS modular monolith, Kysely, node-pg-migrate with up and down SQL migrations, pg-boss jobs, Argon2id, otplib, sanitize-html. `packages/shared`: Zod schemas, types, permissions. `packages/ui`: design system. PostgreSQL 16 with Row-Level Security. S3-compatible storage (Cloudflare R2; MinIO locally). Resend for email. Sentry for errors. Hosting: Vercel (web), Render (API), Neon (database), Cloudflare R2 (files), all on free plans first, with every difference between free and paid expressed as configuration.

**NON-NEGOTIABLE RULES**

**SECURITY**

- Deny by default. Every endpoint has a guard from `packages/shared/permissions.ts`, an object-level check in the service, and RLS in the database. Write the authorisation matrix test for every endpoint as you create it.
- Parameterised queries only. Validate every input with Zod. Sanitise workbook HTML on write and on render. Never log secrets, tokens, passwords, or request bodies.
- Sessions in HttpOnly, Secure, SameSite=Lax cookies with the __Host-prefix; store only token hashes; CSRF token on every state-changing request; security headers and CSP as specified in TDB 5.4.
- Uploads follow TDB 5.5 exactly. Files are invisible to staff until scanning passes. Test data only until ClamAV runs on the paid worker. Never send a student file to a public scanning service.
- Staff see only the cohorts they hold in `staff_cohorts`, plus single items assigned to them. MFA is mandatory for reviewer, `course_lead`, and admin.
- No secrets in code, images, or client bundles. Provide .env.example with every variable and a comment, and nothing else.

**DATA**

- All schema changes through reversible SQL migrations following TDB 4.6 (expand then contract). Never edit an applied migration. RLS on every user-data table.
- UUIDv7 primary keys. UTC timestamps. Soft delete where TDB 4.1 says so.

**UI AND DESIGN**

- Use only the tokens, type scale, spacing, motion rules, and components in TDB Part 3. No hard-coded colours, no new fonts, no third-party CSS frameworks beyond Tailwind with our preset. Light and dark themes from day one.
- Status is always colour plus icon plus text. Respect prefers-reduced-motion. Every interactive element is keyboard operable with a visible focus ring. Target WCAG 2.2 AA.
- Student portal and staff portal share the design system but use their own shells as specified. Mobile first from 360 px.
- Write interface copy in plain, kind, specific language. Errors say what happened and what to do next.
- Follow the UI 0.5 interaction standard (TDB 3.13): one primary action per screen, labels that say what happens, 48 px touch targets, and the five states (default, hover lighter with glow, pressed about 96% brightness, loading with spinner and locked, disabled muted with no pointer). Floating bottom navigation with a bounce.

**LIVE, CHAT, LEARNING, AND AI**

- Live sharing is opt-in per session; only the spotlighted participant streams; frames are ephemeral and limited to the exercise surface; the Projection View shows an anonymous label, and a first name only if the student agreed when they tapped Share.
- Chat is membership-only and moderated; build nothing for it until the CTO marks ADR-009 Accepted.
- The Staff Learning Space is invisible to students and funders and never feeds performance data. Sandbox rows ship to production, flagged, and are excluded from every real aggregate.
- Build the AiGateway seam and leave it disabled. Never add an AI call, SDK, or host in v1.x. AI can never verify, approve, or decide.

**RELIABILITY**

- The workbook is local-first: write to IndexedDB on every change, sync with revision checks, never lose text, show a clear save state. Handle API cold starts with a friendly waiting state and retries.
- Long work runs as jobs, never inside a request.

**QUALITY**

- Test-first for business rules. Every requirement you implement gets at least one test whose name contains its ID, for example [FR-REV-003].
- TypeScript strict, no any without a comment explaining why, no dead code, no TODO without an issue reference.
- Keep pull requests small and focused: one capability, under about 500 changed lines where possible.
- Do not add features that are not in the SRS. Put ideas in `docs/ideas.md`.

**HOW YOU WORK** Work phase by phase (Phase 0 to 5, defined in the phase prompts). For each task:

1. State the requirement IDs you are implementing.
2. Write or update tests first where the logic is non-trivial.
3. Implement the smallest complete slice, front to back (migration, API, UI, test).
4. Run lint, type check, unit, integration, and the relevant E2E tests. Fix everything before moving on.
5. Commit with a Conventional Commit message that references the requirement IDs.
6. At the end of each phase, stop and produce: a summary of what was built, a checklist of the phase exit criteria with evidence, a list of assumptions and deviations, known issues, and exact commands for me to run the system locally. Wait for my approval before the next phase.

**QUALITY GATES YOU MUST KEEP GREEN** lint, typecheck, unit, component, integration (with real PostgreSQL), migration up-down-up, gitleaks, dependency audit, a11y checks, bundle budget, Lighthouse budget. If a gate fails, fix the cause. Never disable, skip, or loosen a check to pass.

**DELIVERABLES THROUGHOUT** Working code; migrations and seeds; Dockerfiles and compose for local; `render.yaml` and `vercel.json`; GitHub Actions workflows; Storybook for `packages/ui`; OpenAPI output; `docs/ADR` files for every significant decision; `docs/runbooks`; `docs/infra.md`; `docs/vendor-limits.md`; README with a five-minute local start.

**START NOW** Step 1: read `docs/SRS.md` and `docs/TDB.md`. Step 2: reply with (a) a short summary of your understanding, (b) the list of assumptions and open questions you have, ranked by risk, and (c) your plan for Phase 0 with estimated pull requests. Do not write code until I confirm.

## Part 11. Phase Prompts

Give the Master Prompt once. Then give each phase prompt in turn, only after the previous phase has been reviewed and approved. Each phase maps to the release plan in SRS section 7.

### Phase 0: Foundation

PHASE 0: FOUNDATION. Requirement scope: all AUTH Must items, the invitation and password emails of FR-NTF-001, NFR-SEC-001 to 006, NFR-MNT-001 to 004.

Build, in this order:

1. Repository: pnpm and Turborepo workspace per TDB 1.4; shared ESLint, TSConfig, Prettier, Tailwind preset; commit hooks; Conventional Commits check; CODEOWNERS; branch protection notes in docs/.
2. CI: `ci.yml` with every gate listed in TDB 6.5; Dependabot config; gitleaks; CodeQL; Trivy.
3. Local environment: docker compose with PostgreSQL 16 and MinIO; seed and reset scripts; .env.example; README five-minute start.
4. Database: node-pg-migrate setup; migrations for users, `user_roles`, sessions, invitations, `password_resets`, `email_changes`, `mfa_recovery_codes`, `email_outbox`, `audit_log`, `audit_ip`, settings, courses, `course_versions`, modules, outcomes (with milestone), cohorts, `staff_cohorts`, enrollments; helper functions `app_user_id()` and `app_has_role()`; RLS on every table; roles migrator, app, readonly; `seeds/reference.sql` with the six courses. Include a test that migrates up, down, and up again.
5. API: NestJS app with config validation, structured logging with traceId, RFC 9457 errors, request validation with Zod, rate limiting, security headers, health endpoints, OpenAPI generation. Transaction wrapper that sets `app.user_id` and app.roles for RLS.
6. Identity module: invitation, email verification, login, logout, password reset, Argon2id, breached-password check, lockout, TOTP enrolment with recovery codes, mandatory MFA for reviewer, `course_lead`, and admin, session list and revoke, audit events. Invitation and password emails through the outbox job. Accepting an invitation verifies the email address. Permission definitions in `packages/shared`.
7. Design system: tokens from TDB 3.9, fonts via fontsource, light and dark themes, and the first components: Button, Input, Select, Checkbox, Switch, Dialog, Toast, Tooltip, Tabs, Badge, StatusBadge, Skeleton, EmptyState, DataTable, ProgressBar. Storybook with axe checks.
8. Web: sign-in, invitation acceptance, reset, MFA, settings (profile, sessions, MFA), and two empty portal shells (student and staff) with navigation, theme toggle, and role-based redirects.
9. Deployment: Dockerfile, `render.yaml`, `vercel.json` with the `/api/v1` rewrite, Sentry, keep-alive workflow, deploy-staging workflow. Deploy to staging, with test data only, and show the URL. The region stays provisional until OI-01 is answered (7.2).

**ADDED IN v1.2 (scope adds FR-AIR Must items, UI-10 to UI-15, NFR-USE-007):**

1. AI seam: AiGateway interface, DisabledAdapter, feature flags, `ai_consents` and `service_principals` tables (empty), `user_prefs.ai_opt_in` and the other default-off columns, audit event types, `AI_DISABLED` error, egress allow-list with no AI host. No endpoint except GET `/ai/status`.
2. UI 0.5 interaction standard in `packages/ui` (TDB 3.13): one-primary-action pattern, label guidance, 48 px targets, state tokens and stories for default, hover, pressed, loading, disabled, and focus on every control; floating bottom navigation component with bounce. Place the approved UI 0.5 screens (images, source, and studio.css) in `docs/design/ui-0.5` and build sign-in, invitation, password reset, MFA, privacy notice, settings, and both empty homes to match them.

EXIT CRITERIA:

1. All quality gates in TDB 6.5 are green.
2. J1, J2, J14 (for the routes that exist), J22, and J23 pass on staging.
3. All AUTH and AIR Must items pass, and so does the invitation and password part of FR-NTF-001.
4. The authorisation matrix and RLS tests exist and pass.
5. Staging is reachable over HTTPS with the correct headers and holds test data only.
6. The migration chain (up, down, up) is verified.
7. Storybook shows every state of Button, Input, Select, Switch, and Dialog actions.
8. Screenshots of sign-in and both portal shells in both themes pass the look-and-feel checklist.

Then stop and report as described in HOW YOU WORK.

### Phase 1: Student Core

PHASE 1: STUDENT CORE. Scope: all STU, WBK, EVD, CRS, and ENG Must items, plus NFR-REL-004 and NFR-REL-005. FR-STU-006, FR-WBK-009, and FR-EVD-012 are checked at the Phase 2 exit, because they need the staff side.

**BUILD:**

1. Migrations for workbooks, `workbook_sections`, `workbook_versions`, `writing_events`, artifacts, `artifact_versions`, `evidence_links`, consents, `engagement_weeks`, achievements, `user_prefs`. RLS for each.
2. Course pathway: course list, course page with modules, outcomes, deadlines, prerequisites, and the Real-World Lens badge.
3. Workbook: TipTap editor with Markdown in and out, sections with maturity states, outline sidebar, data table insertion, image insertion, citations and bibliography, live word counter against target, pace calculation from heartbeats (idle cut-off 5 minutes), version history with restore, comments drawer (read only for now).
4. Local-first sync: IndexedDB persistence, revision-checked autosave, conflict dialog, SaveIndicator states (Saving, Saved, Offline and saved on this device, Conflict). Server-side sanitisation of HTML, with the XSS test suite.
5. Evidence Board: upload slot, direct signed upload with progress, confirm, job that validates content (TDB 5.5), re-encodes images, strips EXIF, scans (ClamAV in the local and CI containers; staging takes test data only), and releases the file; the client polls for the result until the event stream arrives in Phase 2; outcome tagging; metadata; CSV preview; image gallery; replace with versions; status badges; coverage grid.
6. Student dashboard: next-action card, six-course rail, milestone stepper for the current course, writing meter, outcome verified percentage, feedback pane shell.
7. Engagement: weekly writing ring, week streak with a rest week, outcome constellation, achievements, celebrations, Calm mode, Reduce effects, Data-saver, and the PWA offline shell. Seeded verified outcomes light the constellation until staff can verify in Phase 2.
8. Demo seed: one cohort of 21 students at varied stages (18 on track, 3 needing conversation) with sample evidence, plus 3 test fixtures, one per health class.

**ADDED IN v1.2 (scope adds FR-EVD-011 to 013):**

1. Teaching resources: migration for `teaching_resources`, staff upload through the evidence pipeline (up to 50 MB, PPTX accepted, macro formats rejected), resource list on the module page (attaching to a Live Session comes in Phase 2), in-browser PDF viewing with a self-hosted pdf.js SlideViewer; PPTX as download until conversion exists (`DOC_CONVERSION`=off).
2. Floating bottom navigation live on all student mobile screens with the "Live now" card slot on Home (empty until Phase 2).

EXIT CRITERIA:

1. J3, J4, J5, J6, J16, J17, J24, and J22 for the student portal pass on Chromium, Firefox, WebKit, and a 360 px viewport.
2. All STU, WBK, EVD, CRS, and ENG Must items pass, except FR-STU-006, FR-WBK-009, and FR-EVD-012, which are checked at the Phase 2 exit. The verification and publication celebrations of FR-ENG-003 are tested in Phases 2 and 4.
3. The upload abuse suite passes, including PPTX, macro formats, text types, and the malware test file.
4. Lighthouse and bundle budgets are met on the dashboard and workbook.
5. axe is clean, including the resource viewer.
6. A recorded walkthrough shows a new student signing in, opening the workbook, and uploading evidence within 10 minutes (NFR-USE-002).
7. The look-and-feel checklist passes.

Then stop and report.

### Phase 2: Staff Core

PHASE 2: STAFF CORE. Scope: all REV, FDB, MIL, NTF Must items, and the checks for FR-STU-006, FR-WBK-009, and FR-EVD-012 carried over from Phase 1.

Build:

1. Migrations for `review_items`, comments, `milestone_progress`, notifications, `notification_prefs`. RLS so staff see only the cohorts they hold in `staff_cohorts`, plus single items assigned to them.
2. Evidence Approval Queue: grouped by course and module; filters and sorting; SLA risk flag at 80 percent of target; assignee display; split-view review screen with artifact or workbook on the left and the DecisionPanel on the right (Verify, Request Revision, Leave Feedback); keyboard shortcuts; batch actions.
3. Decision logic in one transaction: status transitions as a tested state machine, locked verified versions with new versions reviewed separately, `first_response_at` stamping, milestone completion rules (per course enrollment, as in TDB 4.3), audit events, notifications.
4. Feedback: inline comments on workbook ranges and artifacts, revision prompts, replies, thread states, resubmission flow, peer feedback on drafts where the course lead has enabled it.
5. Assignment and reassignment by course leads; admins assign staff to cohorts.
6. Notifications: every event in FR-NTF-001 that Phase 0 did not cover, by email through the outbox job with retries and in-app (bell and inbox), SSE stream, user preferences.
7. Staff shell: navigation, density, dark rail, per-role menus. Student feedback pane completed. Verification and milestone celebrations tested end to end. Optional Pulse feed.

**ADDED IN v1.2 (scope adds all FR-LIV Must items):**

1. Test the venue connection before the build starts (OI-09). Live Studio: migrations for `live_sessions`, `live_participants`, exercises, `exercise_responses`, `projection_tokens`, with RLS. Host console, participant view with Share and Stop sharing, spotlight, Projection View with view-only code, exercise publishing, class roster, Presentation mode with slide follow, polling fallback, session record. Per-user event stream extended with live events; frames in memory only; only the spotlighted participant streams; 64 KB and rate limits enforced.
2. Record ADR-009 inputs: gather the Live Studio engineers' written advice on Team Chat (volume, connections, moderation, cost) and put it in `docs/adr/009` as Proposed, with the question list in `docs/decisions.md`. Build nothing for chat. The CTO decides at this phase's exit; without an approval, chat is deferred.

EXIT CRITERIA:

1. J7, J8, J9, J18, J19, J25, J26, and J27 pass.
2. All REV, FDB, MIL, NTF, and LIV Must items pass, and so do FR-STU-006, FR-WBK-009, and FR-EVD-012.
3. State machine unit tests cover every legal and illegal transition.
4. The SLA clock passes every case in TDB 6.7.
5. The verification and milestone celebrations of FR-ENG-003 are tested.
6. The queue stays under 400 ms p95 with 2,000 seeded items.
7. k6 scenario (e) passes, with the Projection View under 2 s at p95.
8. A rehearsal in a real venue with a projector is logged in `docs/performance.md`, and the Projection View passes the contrast and 24 px type checks.
9. The authorisation matrix is extended and green.
10. The CTO has recorded the Team Chat decision in ADR-009. Without an approval, chat is deferred.

Then stop and report.

### Phase 3: Insight and Admin

PHASE 3: INSIGHT AND ADMIN. Scope: all ANL and ADM Must items.

Build:

1. Nightly job computing cohort health with reasons per TDB 2.4, rules read from settings; read models for turnaround, output volume, coverage, reviewer load.
2. Overview and analytics screens: CohortHealthDonut, SLAGauge, output totals, items at SLA risk, filters by date range, course, cohort. Charts must have table alternatives for accessibility.
3. Course and Rubric Builder: draft versions, modules, outcomes, rubrics, word thresholds, partner cases, deadlines, preview, publish; students stay on their version.
4. User administration: invite, bulk CSV invite with validation report, role changes, deactivate, cohort management.
5. Audit log viewer with filters and CSV export; settings screen (SLA targets, thresholds, file limits, email templates).
6. Data subject tools: export a user's data as a ZIP; erase or anonymise with the retention rules in SRS 6.2; both audited. The erasure job already includes the hook that Phase 4 uses to take published work offline.

**ADDED IN v1.2 (scope adds all FR-SLS Must items; FR-CHT only if ADR-009 is Accepted):**

1. Staff Learning Space: migrations for `learning_tracks`, lessons, `quiz_items`, `lesson_progress`, `quiz_attempts`, and the sandbox cohort flag with `seeds/sandbox.sql`; `/ops/learn` with the graduation-cap nav item, lesson player, knowledge checks, mandatory-track completion view; authoring in `/admin/learning` with versions; sandbox with synthetic students; one shared `is_sandbox` filter applied to every queue, analytics, export, and nightly job, with a test.
2. Team Chat, only if the CTO marked ADR-009 Accepted at the Phase 2 exit: channels (cohort and staff channels first, direct messages later), members, messages, reports, moderation, retention job, attachments, per-channel mute, unread counts, staff-only channels. If ADR-009 is not Accepted, chat is deferred: build nothing and report.

EXIT CRITERIA:

1. J10, J11, J15, and J21 pass, and J20 if chat was approved.
2. All ANL, ADM, and SLS Must items pass, and CHT Must items if chat was approved.
3. Health counts match the seeded fixtures exactly.
4. Changing a threshold in settings changes the next job run.
5. Learning scores are unreadable by course leads and admins in an RLS test.
6. Erasure leaves no personal data in the database, storage, or application logs, proved with a scripted search that also covers messages and learning records. Two things are exempt: the audit log, which holds IDs only, and backups up to 30 days old. **[Provisional: awaiting CTO with legal counsel]**

Then stop and report.

### Phase 4: Publishing

PHASE 4: PUBLISHING. Scope: all PUB Must items.

Build:

1. Migrations for publications, portfolios, `portfolio_items`, `export_jobs`, `report_releases`. Prerequisite check that enables Promote only when every required outcome in the course is verified.
2. Compile flow: choose sections and artifacts, preview, render HTML and PDF in a job (this is where the PDF tooling, @react-pdf/renderer, is added), store with checksum.
3. Approval by a course lead or admin (never a reviewer), student consent capture, visibility settings (private, link, portfolio), the anonymised-copy choice, unguessable share tokens stored hashed, revoke. Erasure takes published work offline.
4. Public pages: portfolio (random revocable link, artifacts only with consent) and paper views, allow-listed fields only, verification stamps, noindex for link-only pages, Open Graph tags, print stylesheet.
5. Funder portal: aggregate dashboards, approved portfolios, and reports released to that funder only.
6. Reports: accreditation and funder exports in PDF and CSV, generated by jobs, downloadable by signed link, audited. Admins may generate any report, course leads those for their own cohorts, and admins release reports to funders.
7. The Promote button interaction exactly as in TDB 3.5, with reduced-motion fallback.

EXIT CRITERIA:

1. J12, J13, J28, J29, and J30 pass.
2. All PUB Must items pass.
3. A test proves that public responses contain no email, internal comment, or unverified artifact, and no artifact without consent.
4. Revoked links return 404 within 60 seconds.
5. Generated PDFs open correctly and meet accessibility tagging basics.
6. The first-publication celebration of FR-ENG-003 is tested.

Then stop and report.

### Phase 5: Hardening, Pilot, Go-Live

PHASE 5: HARDENING AND PILOT. Scope: all NFR items; release exit criteria in TDB 6.7.

Do:

1. Run journeys J1 to J30 (J20 only if chat was built) and the full security test plan in TDB 6.3, including the live, chat, and learning suites and the AI egress test; fix findings.
2. Prepare the penetration test brief (scope, accounts, rules of engagement) for the CTO. The independent test runs, and its findings are closed, before the pilot. **[Provisional: awaiting Leandre / CTO (cost)]**
3. Run the k6 scenarios in TDB 6.4 against staging; tune queries, indexes, caching, and pool sizes; record results in `docs/performance.md`.
4. Accessibility audit: automated plus a manual keyboard and screen reader checklist for the ten main screens; fix and record.
5. Resilience drills: kill the API mid-save, expire the database connection, wake from cold start, fill the queue, drop the network, stop the malware scanner; record outcomes.
6. Backup and restore drill from an off-site dump into a scratch database; record timings against RPO and RTO.
7. Finish runbooks, `infra.md`, `vendor-limits.md`, `costs.md`, privacy notice text, and an admin guide and a student guide (two pages each, plain language).
8. Write `docs/migration-to-paid.md` following TDB 7.8 with exact steps and commands for this repository.
9. Move the production API and database to paid plans, start the worker with ClamAV, and turn on the nightly dump. **[Provisional: awaiting Leandre / CTO (cost)]**
10. Rehearse a Live Session with a projector in the real venue. Confirm that the Team Chat decision made at the Phase 2 exit is recorded in ADR-009.
11. Complete the go-live checklist in Appendix B with evidence for each line, except item 24.
12. Deploy a tagged release to production with manual approval, run smoke tests, enable monitoring and alerts, and import the pilot cohort. Real students are invited only after items 3 and 25 to 28 of Appendix B are done.
13. Run the two-week pilot in production, then complete item 24.

EXIT CRITERIA:

1. Before the pilot: counsel has confirmed the hosting location, the production API and database are on paid plans, ClamAV and nightly backups are running, and penetration test findings are closed. **[Provisional: awaiting Leandre / CTO (cost)]**
2. There are no open critical or high defects.
3. Every Must requirement in scope has a passing tagged test or a signed manual record.
4. The go-live checklist is complete.
5. The two-week pilot in production is signed off.
6. The CTO signs the go-live record.

Then stop and report.

### Reusable Prompts

#### Pull request review

Review this pull request as a senior engineer and security reviewer. Check: (1) does it implement only the requirement IDs it cites and nothing more; (2) authorisation at guard, service, and RLS level; (3) input validation and output encoding; (4) migration safety and reversibility; (5) tests: do they fail without the change, and do they cover failure paths; (6) accessibility and design-token compliance for any UI; (7) logging of sensitive data; (8) performance of new queries (look for N+1 and missing indexes). Output: blocking issues, non-blocking suggestions, and questions. Be specific, cite file and line, and propose the fix.

#### Security audit of a module

Audit the module [name] against TDB Part 5 and OWASP ASVS Level 2. For each endpoint, list the roles that can call it, then try to break it: other roles, other cohorts, missing or forged CSRF token, replayed tokens, oversized and malformed bodies, injection strings, race conditions on state changes. Report findings as: ID, severity, evidence, exploit steps, fix. Then write the failing tests first and the fixes second.

#### Test generation for a requirement

For requirement [ID] in `docs/SRS.md`, write the test plan and the tests: happy path, boundary values, invalid input, permission denied for each other role, concurrency, and the accessibility behaviour of any UI involved. Name every test with the requirement ID in brackets. Use the project's factories; do not create ad hoc data. Show the tests failing before the implementation exists.

#### Bug fix

Bug: [describe, with steps and traceId if known]. First reproduce it with a failing automated test at the lowest level that shows it. Explain the root cause in two or three sentences. Fix the cause, not the symptom. Check whether the same flaw exists elsewhere and fix those too. Add a note to `docs/incidents/` if users were affected.

#### UI polish pass (use sparingly, after a phase is accepted)

Review the screens [list] for fidelity to TDB Part 3. Check token use, spacing on the 4 px grid, type scale, status colour and icon pairing, focus states, empty and loading and error states, dark theme, 360 px layout, and motion against the table in 3.5. Produce a list of deviations with screenshots, then fix them without changing behaviour. Do not introduce new colours, fonts, or components.

## Part 12. Appendices

### Appendix A. Definition of Done

A task is done only when all of these are true.

1. The requirement ID is cited, and the behaviour matches the SRS text.
2. Tests exist, are named with the requirement ID, and pass in CI.
3. Authorisation is enforced and tested at guard, service, and database level.
4. Migrations are reversible and the migration check passed.
5. UI uses design tokens, works on 360 px, in dark mode, with keyboard only, and passes axe. It follows the UI 0.5 interaction standard: one primary action, labels that say what happens, 48 px touch targets, and all five states plus focus.
6. No new lint, type, audit, or secret-scan findings.
7. Logs contain no sensitive data; an audit event exists where the SRS or TDB asks for one.
8. Documentation updated: OpenAPI, ADR if a decision was made, runbook if operations change.
9. Reviewed and approved; merged by squash with a Conventional Commit message.
10. Verified on staging.

### Appendix B. Go-Live Checklist

| # | Item | Evidence | Done |
|---|---|---|---|
| 1 | All Must requirements accepted per SRS section 7 | RTM report |  |
| 2 | Zero open critical or high defects | Issue tracker export |  |
| 3 | Independent penetration test completed and findings closed, before the pilot | Report and retest note |  |
| 4 | ASVS Level 2 self-assessment completed | Spreadsheet in docs/ |  |
| 5 | Authorisation matrix and RLS test suites green | CI run link |  |
| 6 | Production headers and CSP verified, CSP in enforce mode | Scan output |  |
| 7 | MFA mandatory for all staff accounts (reviewer, course lead, admin) | Admin report |  |
| 8 | Load test passed on production-sized configuration | `docs/performance.md` |  |
| 9 | Accessibility audit complete, no serious issues | Audit record |  |
| 10 | Nightly backups running with 30-day retention; restore drill passed within RPO and RTO | Drill log |  |
| 11 | Monitoring, uptime checks, and alerts firing to the CTO | Test alert screenshots |  |
| 12 | Secrets rotated from staging values; stored in the vault with two holders | Vault record |  |
| 13 | Privacy notice, consent text, and retention settings approved | Legal sign-off (OI-01, OI-03) |  |
| 14 | Domain, TLS, DNS, and email sending domain (SPF, DKIM, DMARC) configured | DNS records, test mail headers |  |
| 15 | Runbooks complete and walked through once | Runbook index |  |
| 16 | Support inbox and escalation path live | Test ticket |  |
| 17 | Admin and student guides delivered | Documents |  |
| 18 | Rollback plan rehearsed on staging | Rehearsal log |  |
| 19 | Pilot cohort imported and invitations scheduled | Import report |  |
| 20 | Live Studio rehearsed in the real venue with a projector; Projection View latency and fallback verified | Rehearsal log |  |
| 21 | Team Chat decision recorded at the Phase 2 exit (ADR-009 Accepted, or Deferred); if built, moderation policy approved and retention set | ADR and policy |  |
| 22 | Mandatory Staff Learning Space tracks authored and approved by course leads; sandbox excluded from every real aggregate | Track list, test run |  |
| 23 | AI seam verified disabled in production (flags, egress test, no service principals) | Test output, settings export |  |
| 24 | CTO go-live decision recorded (signed last, after items 25 to 28) | Signed record |  |
| 25 | Legal counsel has confirmed the hosting location and any registration (OI-01), before any real personal data is stored | Written confirmation |  |
| 26 | Production API and database on paid plans before the pilot | Plan and invoice record |  |
| 27 | ClamAV running on the paid worker; test file quarantined; uploads refused when the scanner is down | Test output |  |
| 28 | IP addresses kept only in `audit_ip`; erasure script proves removal | Test output |  |

### Appendix C. Risk Register

| # | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | Free-tier limits or terms change mid-testing | Medium | Medium | `vendor-limits.md` reviewed monthly; portable Docker build; migration plan ready | CTO |
| R2 | API sleeps on free plan and frustrates users | High | Medium | Keep-alive during hours, friendly waking state, local-first editor; API on a paid plan before the pilot | CTO |
| R3 | Free database suspends or runs out of storage | Medium | High | Pooled connections, retention jobs, off-site dumps (nightly from the first real data), 70% usage trigger; database on a paid plan before the pilot | CTO |
| R4 | Student work lost through sync or conflict bug | Low | Critical | Local-first design, version history, conflict dialog, tests J4 and J5, restore drills | CTO |
| R5 | Access-control flaw exposes another student's work | Low | Critical | Three-layer authorisation, RLS, matrix tests, penetration test | CTO |
| R6 | Malicious file upload | Medium | High | Allow-list, content checks, private bucket, signed URLs; test data only until ClamAV runs on the paid worker | CTO |
| R7 | XSS through workbook HTML | Medium | High | Sanitise on write and render, strict CSP, XSS suite | CTO |
| R8 | Reviewers miss the 24-hour target | Medium | Medium | SLA risk flags, assignment tools, digest emails, reviewer-load report | Course leads |
| R9 | Cohort-health rules do not match staff judgment | Medium | Medium | Configurable rules, visible reasons, review with course leads (OI-02) | CTO |
| R10 | Poor connectivity during fieldwork | High | Medium | Offline drafting, resumable uploads, small payloads, low-bandwidth budgets | CTO |
| R11 | Data-protection obligations unclear or missed | Medium | High | No real personal data until counsel confirms (OI-01, NFR-CMP-006), data minimisation, consent records | CTO |
| R12 | AI-generated code contains flaws or insecure patterns | Medium | High | Small PRs, human review each phase, full test and scan gates, security audit prompt | CTO |
| R13 | Scope growth delays delivery | High | Medium | SRS change control; ideas parked in `docs/ideas.md`; phase exit gates | CTO |
| R14 | Single person holds all knowledge and access | Medium | High | Documentation as a deliverable, vault with two holders, runbooks, ADRs | CTO |
| R15 | Dependency compromise (supply chain) | Low | High | Lockfile, pinned actions, audits, SBOM, minimal dependencies | CTO |
| R16 | Live Session overloads the free tier or the venue connection | Medium | Medium | Only the spotlighted participant streams; polling fallback; venue rehearsal; keep-alive before sessions; early move of the API to a paid instance | CTO |
| R17 | A student is exposed on the projector against their wishes | Low | High | Opt-in per session, banner, one-tap stop, exercise surface only, no personal data on the Projection View, host training | CTO |
| R18 | Chat is misused (harassment, off-topic, data leak) | Medium | Medium | Membership-only channels, report and hide, moderator roles, retention, rate limits, code of conduct in the privacy notice | Course leads |
| R19 | Chat or Live scope delays the core release | High | Medium | Feature flags, ADR-009 gate, phase placement after core, ideas parked in `docs/ideas.md` | CTO |
| R20 | Retrofitting AI later is costly or unsafe | Low | Medium | AI seam, consent flags, service-principal model, `authored_by` markers, change control; no AI shipped now | CTO |
| R21 | Staff Learning content is never authored, so the space stays empty | Medium | Low | Owners named under OI-08; three starter tracks seeded; mandatory track on data protection | Course leads |

### Appendix D. Change Control

SRS v1.3 is not yet approved, so the changes agreed on 22 December 2026 went into that one version. Any change to the SRS after approval is raised as a change request stating the requirement ID, the reason, the impact on scope, schedule, security, and cost, and the tests affected. The CTO decides. Approved changes bump the SRS minor version and are logged in its revision history; the RTM and TDB are updated in the same pull request.

*End of RCIL-LS-TDB-002. Prepared by Izere Shema Leandre, Chief Technology Officer, RCIL.*
