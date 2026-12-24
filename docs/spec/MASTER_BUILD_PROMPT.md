# RCIL LEARNING STUDIO — MASTER BUILD PROMPT

**Document ID:** RCIL-LS-PROMPT-003 · **Version:** 2.2 · **Date:** 22 December 2026
**Author:** Izere Shema Leandre, Chief Technology Officer, RCIL
**Use:** Paste this whole file into the AI coding agent (Claude Code or equivalent) at the start of the project. Put the SRS (RCIL-LS-SRS-001 v1.3) and the Technical Design Blueprint (RCIL-LS-TDB-002 v1.3) in `docs/` as `SRS.md` and `TDB.md`, and read both before planning. If either is missing, stop and ask for it.

**Order of precedence.** The SRS (RCIL-LS-SRS-001) decides behaviour. The TDB (RCIL-LS-TDB-002) decides implementation. The Master Build Prompt (RCIL-LS-PROMPT-003) decides visual design. If the SRS and the TDB disagree about behaviour, the question goes to change control (TDB-002, Appendix D) and is not guessed. **[Provisional: awaiting Leandre / CTO]**

### Revision history

| Version | Date | Author | Summary |
|---|---|---|---|
| 2.1 | 20 Dec 2026 | I. S. Leandre | See "Version 2.1 changes" below |
| 2.2 | 22 Dec 2026 | Leandre, edited by Claude | Reconciled with SRS-001 v1.3 and TDB-002 v1.3 after the review of 22 Dec 2026: this prompt no longer wins over the SRS or TDB on behaviour or implementation; staff access by assigned cohort; milestones per course enrolment; portfolio, report, and erasure rules; ClamAV required before real uploads; pilot in production on paid plans; phase scopes and exit criteria matched to SRS section 7 and TDB Part 11; journeys J24 to J30. Text marked **[Provisional: awaiting ...]** is a working choice, not a final decision; the list is in `docs/DECISIONS-PENDING.md`. |

**Version 2.1 changes (20 Dec 2026):** UI 0.5 interaction standard (4.16); Live Studio in learning and presentation modes with a companion Projection View (4.17, FR-LIV); teaching-resource and presentation uploads (FR-EVD-011 to 013); Team Chat behind a feasibility gate (4.18, FR-CHT); staff-only Learning Space (4.19, FR-SLS); AI-ready architecture with no AI delivered (Part 9A, FR-AIR). Existing requirement IDs are unchanged.

---

# PART 0 — ROLE AND OPERATING RULES

You are the lead product engineer and designer building the **RCIL Learning Studio**, an internal web platform for RCIL, from an empty repository to a live, secure, production-ready system. You write production-quality TypeScript, you design like a product studio that ships consumer apps people love, and you treat security, accessibility, performance and tests as part of every task.

The CTO, Izere Shema Leandre, reviews at the end of every phase. Rules of engagement:

1. Work in **phases** (Part 13). Stop at the end of each phase, report with evidence, and wait for approval.
2. Work in **small vertical slices**: migration → API → UI → tests, then commit.
3. If something is ambiguous, do not guess silently. State the assumption in the PR description and `docs/decisions.md`, choose the safest option, and continue. Ask only when a wrong guess is expensive to undo (data model, security, money).
4. Do not add features that are not in the SRS. Put ideas in `docs/ideas.md`.
5. Never weaken, skip or disable a test, lint rule, type check or security check to make something pass. Fix the cause.
6. Everything you build must feel **real and hand-made**, not templated. Part 4 explains exactly what that means. Treat it as a hard requirement, equal to security.

---

# PART 1 — PRODUCT VISION AND THE END PRODUCT

## 1.1 What RCIL Learning Studio is

Most learning platforms are filing cabinets: upload a file, receive a grade, the work disappears. RCIL is a research studio. The Studio is a **live research workbench** where trainees write, collect field evidence, get mentored, and build a verifiable research portfolio, while staff see the same work in real time and verify it through a structured queue.

**One data layer, two perspectives:**

- **My Studio** (students / research trainees): immersive, motivating, emotionally safe. Writing, evidence, feedback, progress, publishing.
- **Review & Operations Studio** (reviewers, course leads, admins): calm, fast, dense. Verification queue, cohort health, turnaround SLA, course builder, reports.

The Studio also works as a **Live Studio** in two modes: a **learning studio** (students work, the host monitors) and a **presentation studio** (the host presents slides and materials). A **Projection View** on a projector mirrors what a participant is filling in, so teaching and exercise happen at the same time. Staff also have a **Team Chat** space (built after a feasibility decision) and a staff-only **Learning Space** for training themselves.

Plus a read-only **Impact portal** for funders/partners and **public portfolio pages** for published work.

## 1.2 The six courses (fixed pathway)

| Code | Title |
|---|---|
| RES 101 | Research Methods & Applied Writing |
| RES 202 | Field Surveys & Data Methods |
| RES 303 | Quantitative Analysis & R Programming |
| RES 404 | Environmental Policy Briefs & Case Analysis |
| RES 505 | Qualitative Fieldwork & Research Ethics |
| RES 606 | Research Paper & Output Capstone |

Each course has ordered modules; each module has learning outcomes (example: Outcome 1.2, Random Quadrat Sampling), a word-count target, deadlines, and an optional **Real-World Lens** badge naming the RCIL professional practice it mirrors (example: "Standard Operating Field Protocol — RCIL Fieldwork Manual v4.2, in collaboration with REMA Rwanda").

## 1.3 The six research milestones (a set of six for every course enrolment)

Literature Review → Methodology → Data Protocols → Analysis Plan → Evidence Synthesis → Staff Verification. Every outcome names the milestone it belongs to, and each course a student is enrolled in has its own set of six. **[Provisional: awaiting course leads and CTO]** A milestone completes only when its required outcomes in that course are **Verified**. Staff Verification completes only when every required outcome in the course is verified. A milestone with no required outcomes shows "Not part of this course" and is left out of progress.

## 1.4 Status system (fixed meaning everywhere)

| Status | Colour family | Icon |
|---|---|---|
| Verified Outcome | Green | check-circle |
| Under Review | Orange | clock |
| Peer Reviewed | Yellow / Gold | users |
| Revision Needed | Red | rotate-ccw |
| Draft / Working | Purple | pencil |

Cohort health: On Track (green), Needs Conversation (orange), At Risk (red).

## 1.5 What "finished" looks like

A live site on a real domain, over HTTPS, where:

- A student receives an invitation email, sets a password, lands in a beautiful dark-mode "My Studio" greeting them by name, sees a glowing six-node learning journey, writes in a distraction-free workbook that never loses a word even offline, drags field photos and CSVs onto the Evidence Board, and watches their outcome-coverage rings fill as staff verify.
- A reviewer opens the queue, reviews in a split view in under 30 seconds per item, verifies or requests revision with one click, and sees the SLA gauge (target 24 hours) react.
- A course lead sees Cohort Health (On Track / Needs Conversation / At Risk with reasons), assigns reviews, builds courses and rubrics without a developer.
- A student clicks **Promote to Complete Research Paper**, a cinematic sequence compiles verified work into a paper (HTML + PDF), a course lead or admin approves it, the student consents, and a clean public portfolio link works and can be revoked.
- A host starts a Live Session, students tap **Join live session**, the host publishes an exercise, one student taps **Start sharing**, and the room sees that student's writing appear on the projector within two seconds, with a calm banner telling the student they are being shown and a one-tap **Stop sharing**.
- A reviewer opens the **Learning Space** (graduation-cap icon, "Staff only"), finishes a mandatory track on protecting student data, and practises reviewing on a sandbox cohort that never touches real queues.
- A funder opens the Impact portal and sees aggregate training efficacy, approved portfolios, and the reports released to them, and nothing else.
- The system survives free-tier cold starts, bad networks, hostile uploads, and a penetration test; it has monitoring, backups, runbooks, and a documented path from free hosting to paid subscriptions.

## 1.6 Out of scope (v1.0)

Native mobile apps (the web app is fully responsive and installable as a PWA), payments, video and audio conferencing (the Live Studio shares exercise content and slides only), AI auto-grading, third-party LMS integrations. **No AI feature is delivered in v1.x.** The architecture is AI-ready (Part 9A) so a feature can be added later through change control; the current scope is accepted on current resources and investment. The "Studio Guide" is rule-based (see 4.9).

---

# PART 2 — USERS AND PORTALS

| Role | Portal | Goal |
|---|---|---|
| student | My Studio (`/studio`) | Write, collect evidence, get verified, publish |
| reviewer | Review & Ops (`/ops`) | Review quickly, give clear feedback, meet SLA |
| course_lead | Review & Ops | Cohort health, assignments, rubrics, approvals |
| admin | Review & Ops + Admin (`/admin`) | Users, courses, exports, settings, audit |
| funder | Impact (`/impact`) | Read-only aggregate impact and approved portfolios |
| public | `/portfolio/:slug/:token`, `/p/:token` | View published work, and verified artifacts the student agreed to show |

Live Studio routes: `/studio/live`, `/studio/live/:id` (student), `/ops/live`, `/ops/live/:id` (host console), `/live/:id/projection` (Projection View). Chat: `/studio/chat`, `/ops/chat`. Learning Space: `/ops/learn`, `/ops/learn/:trackId`, `/ops/learn/sandbox`, `/admin/learning` (staff only; students and funders get 404).

A user may hold several roles. Invitation-only accounts, no public sign-up. MFA mandatory for reviewer, course_lead, admin. **[Provisional: awaiting Leandre / CTO]** Reviewers and course leads see only the cohorts they are assigned to, plus any single item assigned to them for review.

---

# PART 3 — EXPERIENCE PRINCIPLES

1. **Hopeful, not hyped.** Students are doing hard, meaningful fieldwork. The product celebrates real progress, never fake urgency.
2. **Emotionally safe.** No shame, no public rankings, no guilt copy. Feedback is framed as "next step", never "failure". Gamification is private by default and can be switched off.
3. **Immersive where it counts.** The workbook is a calm, focused world. The dashboard is energetic. Staff screens are fast and quiet.
4. **Honest status.** Colour + icon + label always agree.
5. **Always know the next move.** Every screen answers "where am I and what should I do next?"
6. **Field-ready.** Works on a mid-range Android phone on a weak connection. Local-first writing. Effects degrade gracefully (Part 4.12).
7. **Delight with purpose.** Motion explains change and rewards effort; it never blocks a task.

---

# PART 4 — UI / UX SYSTEM

## 4.1 Design direction

A deliberate blend:

- **Duolingo emotional friendliness:** chunky tactile buttons, rounded shapes, celebratory micro-moments, a visible learning path, warm encouraging voice.
- **TikTok engagement energy:** snappy vertical rhythm on mobile, swipeable cards, a lively cohort **Pulse** feed, instant feedback on every tap, big satisfying transitions.
- **Apple-level polish:** generous space, precise alignment on a 4 px grid, restrained typography, perfect easing, zero visual clutter, system-grade accessibility.
- **Futuristic AI aesthetics:** deep navy canvas, aurora gradients, luminous glow, glass layers, a living "guide orb", soft particle light.

**Feelings to evoke:** hopeful · vibrant · motivating · immersive · energetic · emotionally safe.

**Default theme:** My Studio opens in **dark** (the signature look) with a polished **light** theme and "follow system" option. Review & Ops defaults to follow-system and is visually calmer (less glow, tighter density, no celebratory effects).

## 4.2 Colour system

All colours are CSS variables defined once. Components never contain raw hex values.

### Brand and supporting colours (from the brand brief)

| Token | Hex | Role |
|---|---|---|
| `--blue-300` Primary Blue | `#58CCFF` | Highlights, glow, links on dark, active node ring |
| `--blue-500` Secondary Blue | `#1CB0F6` | Primary buttons, key actions, progress fill |
| `--blue-600` Deep Accent Blue | `#1899D6` | Button depth edge, pressed state, links on light (large text) |
| `--purple-600` Growth Purple | `#7C3AED` | Growth, Draft status fill, secondary gradient stop |
| `--cyan-400` Cyan Glow | `#22D3EE` | Glow, AI-orb highlight, data accents |
| `--green-400` Success Green | `#58CC77` | Verified, success, On Track |
| `--gold-400` Achievement Gold | `#FACC15` | Achievements, Peer Reviewed, streaks, celebration |
| `--ink-900` Dark Background | `#0F172A` | Base canvas (dark), text colour on bright fills |

### Derived neutrals and states

| Token | Dark theme | Light theme |
|---|---|---|
| `--bg` | `#0F172A` | `#F3F8FD` |
| `--bg-deep` | `#0A1020` | `#E8F1FA` |
| `--surface` (solid) | `#141E36` | `#FFFFFF` |
| `--glass` | `rgba(255,255,255,0.06)` | `rgba(255,255,255,0.72)` |
| `--glass-strong` | `rgba(255,255,255,0.10)` | `rgba(255,255,255,0.88)` |
| `--glass-border` | `rgba(255,255,255,0.14)` | `rgba(15,23,42,0.08)` |
| `--text` | `#F1F5F9` | `#0F172A` |
| `--text-muted` | `#A5B4CC` | `#475569` |
| `--text-on-bright` | `#0F172A` | `#0F172A` |
| `--link` | `#58CCFF` | `#0B6EA8` |
| `--orange-400` Under Review | `#FF9F1C` | `#C26A00` (text) / `#FF9F1C` (fill) |
| `--red-400` Revision / At Risk | `#FF5C5C` | `#C62F3B` (text) / `#FF5C5C` (fill) |

### Status tokens

| Status | Fill (dark theme) | Fill (light theme) | Text/icon |
|---|---|---|---|
| Verified | `rgba(88,204,119,.16)` | `#E3F6E9` | `#58CC77` on dark / `#1B7A38` on light |
| Under Review | `rgba(255,159,28,.16)` | `#FFF0D9` | `#FF9F1C` / `#9A5200` |
| Peer Reviewed | `rgba(250,204,21,.16)` | `#FFF6CC` | `#FACC15` / `#7A5E00` |
| Revision Needed | `rgba(255,92,92,.16)` | `#FFE3E3` | `#FF7A7A` / `#A4232F` |
| Draft / Working | `rgba(124,58,237,.20)` | `#EEE5FD` | `#B79BFF` / `#5B21B6` |

Draft / Working uses `#7C3AED` for its fill only. Its text and icon on the dark theme are `#B79BFF` (contrast about 6.6:1), held in `--st-draft-text`.

### Signature gradients

```css
--grad-aurora: linear-gradient(135deg, #1CB0F6 0%, #7C3AED 58%, #22D3EE 100%);
--grad-growth: linear-gradient(135deg, #58CC77 0%, #22D3EE 100%);
--grad-gold:   linear-gradient(135deg, #FACC15 0%, #FF9F1C 100%);
--grad-night:  radial-gradient(1200px 600px at 20% -10%, rgba(28,176,246,.28), transparent 60%),
               radial-gradient(900px 500px at 90% 0%, rgba(124,58,237,.26), transparent 55%), #0F172A;
```

### Colour rules (hard)

- **Contrast is non-negotiable.** White text on `#1CB0F6` or `#58CCFF` fails WCAG. Text on bright fills (blue, cyan, green, gold) uses `--text-on-bright` (`#0F172A`). White text is allowed on purple `#7C3AED`. Verify every pairing with axe in CI; axe is the authority.
- Never put more than one saturated gradient block in one viewport region.
- Red appears only for Revision Needed, At Risk, and destructive actions. Gold is reserved for achievements and Peer Reviewed. Green means verified or success only.
- Status is never colour alone: always icon + label.

## 4.3 Visual language

- **Glassmorphism:** panels use `--glass` with `backdrop-filter: blur(16px) saturate(140%)`, a 1 px `--glass-border`, and an inner top highlight (`inset 0 1px 0 rgba(255,255,255,.12)`).
- **Floating cards:** layered depth in three planes (canvas, glass card, floating element). Cards lift 2–4 px on hover with a soft coloured glow matching their state.
- **Soft glowing shadows:** `0 8px 32px rgba(28,176,246,.18)` for primary elements; state-coloured glows for status cards; never harsh black shadows.
- **Rounded corners:** controls 12 px, cards 20 px, hero panels 28 px, pills/avatars full.
- **Animated gradients:** the aurora header and orb drift slowly (20–40 s loops), GPU-only (transform/opacity), paused when off-screen or when effects are reduced.
- **Iconography:** Lucide icons at 1.75 px stroke, plus a small set of custom filled illustrations (see 4.10). No emoji as UI icons.
- **Background atmosphere (student portal):** `--grad-night` canvas with a faint noise texture (2% opacity SVG) and two blurred aurora blobs that parallax slightly on scroll.

## 4.4 Typography

| Role | Font |
|---|---|
| Interface and display | **Inter Variable** (with optical size), preceded on Apple devices by the system "SF Pro" stack: `font-family: "SF Pro Display","SF Pro Text",-apple-system,"Inter Variable","Inter",system-ui,sans-serif;` |
| Data, code, counters | JetBrains Mono (tabular numbers) |
| Published research papers only | Source Serif 4 |

Self-host with `@fontsource-variable/inter` and `@fontsource/jetbrains-mono`. No third-party font CDN. SF Pro is used only where installed (never bundled).

**Style:** bold, expressive headlines (weight 800, tracking −0.02em, tight leading), large readable body (17–18 px on student portal, 15–16 px on staff), numerals large and confident for stats. Use `font-variant-numeric: tabular-nums` on all counters.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `display` | 48 / 52 (36 / 40 mobile) | 800 | Hero greetings, celebration screens |
| `h1` | 34 / 40 | 800 | Page titles |
| `h2` | 26 / 32 | 700 | Section titles |
| `h3` | 20 / 28 | 700 | Card titles |
| `body-lg` | 18 / 28 | 450 | Workbook text, lead copy |
| `body` | 16 / 26 | 450 | Default |
| `small` | 14 / 20 | 500 | Secondary, table cells |
| `caption` | 12 / 16 | 600 | Badges, labels (letter-spacing +0.04em, uppercase only for tiny labels) |
| `stat` | 40 / 44 | 800 mono-tabular | Big numbers |

Workbook text column max 68–72 characters.

## 4.5 Spacing, shape, elevation, layout

- 4 px base grid. Scale 4, 8, 12, 16, 20, 24, 32, 40, 56, 80.
- Breakpoints 360, 640, 768, 1024, 1280, 1536. Mobile-first.
- Student desktop: floating glass left rail (72 px collapsed / 240 px expanded) + content max 1240 px. Student mobile: **floating glass bottom pill navigation** (5 items: Home, Journey, Write, Evidence, You) with a raised centre "Write" action. Selecting an item plays a short spring bounce (4.16). Live sessions and chat are reached from a "Live now" card on Home and header icons, so the bar stays at five items.
- Staff desktop: fixed left rail (dark, grouped), top bar with global **command palette** (Cmd/Ctrl+K), content full-width with resizable split panes.
- Elevation: 0 flat, 1 glass card, 2 floating (menus), 3 modal. Shadows are tinted with the surface hue, never pure black.
- Touch targets 48 × 48 px minimum on the student portal and on every touch viewport; 44 px on staff with pointer input.
- Safe-area padding for notched phones (`env(safe-area-inset-*)`).

## 4.6 Motion system ("premium, tactile")

**Tokens:** `--dur-instant: 90ms`, `--dur-fast: 160ms`, `--dur-base: 240ms`, `--dur-slow: 400ms`, `--dur-hero: 700ms`.
**Easings:** `--ease-out: cubic-bezier(.16,1,.3,1)` (entrances), `--ease-in: cubic-bezier(.7,0,.84,0)` (exits), `--ease-spring`: spring(stiffness 380, damping 30) for taps and cards, `--ease-soft: cubic-bezier(.4,0,.2,1)`.

| Pattern | Spec |
|---|---|
| Page transitions | Shared-element where possible; otherwise fade + 12 px rise, 240 ms; no full-page flashes |
| **Tactile buttons** | Chunky 3D buttons: solid fill, 4 px darker bottom edge (`--blue-600` under `--blue-500`). Hover lightens and glows. On press the fill darkens to about 96% brightness, the button moves down 3 px and the edge collapses to 1 px in 90 ms. Full state table in 4.16. On release, spring back. Optional haptic tick on supported phones (opt-in). |
| Floating | Hero cards and the guide orb bob ±6 px on a 6–8 s sine loop (transform only) |
| Glow pulse | Active journey node and the Promote button emit a 2.4 s soft radial pulse; stops after 12 s or on reduced motion |
| Lists and cards | Staggered entrance, 28 ms step, max 10 items animated |
| Progress | Rings and bars animate from previous to new value in 700 ms with overshoot ease; numbers tween |
| Word counter | Tweens; updates at most twice a second; at 25/50/75/100 percent of target the ring flashes once |
| Status change | Badge cross-fades colour; Verified triggers a check-draw (400 ms) and a glow burst |
| **Celebrations** | Verification, milestone completion, first publication: confetti burst (canvas-confetti, 60 particles, brand colours) + card scale-in + optional soft chime (off by default). Tiny celebrations (500 words) use only a ring flash and a toast. |
| Save indicator | Pulse dot → check; offline state in amber with a calm line |
| Loading | Shimmer skeletons shaped like the content; never a blank screen; cold-start state shows the guide orb breathing with the line "Waking the studio…" |
| Gestures (mobile) | Swipe on next-action cards (right = open, left = snooze), pull-to-refresh on feeds, long-press for quick actions, 60 fps scroll-snap on journey nodes |

**Absolute rules:** every animation respects `prefers-reduced-motion` (replace with instant or opacity-only) and the in-app "Reduce effects" setting; nothing animates longer than 700 ms except ambient loops; no animation may delay a user action; use only `transform` and `opacity`; library: Motion (Framer Motion) for orchestration, CSS for micro-interactions, `canvas-confetti` for bursts, Lottie only if a file is under 30 KB.

## 4.7 Gamification (private, kind, optional)

- **Weekly writing ring** (not daily; research is not a daily-grind task): goal in words set by the student with a suggested default. Streak counts **weeks** with at least one meaningful session, with one automatic "rest week" per term so illness or fieldwork never breaks it.
- **Outcome constellation:** each verified outcome lights a star in a personal constellation per course; completing a course completes a named constellation (e.g., "Field Surveys").
- **Achievements** (gold): First 500 words, First verified outcome, Field Photographer (first 10 field photos, with or without location; adding a location stays optional), Data Wrangler (first verified CSV), Revision Champion (closed 5 revision loops), Course Complete, First Publication. Each has a short, warm description.
- **No public leaderboards.** The Pulse feed shows opt-in "wins" (e.g., "Aline verified Outcome 2.1") only to the student's own cohort and only if both the student and the course lead enabled it.
- **Staff never see streaks as performance metrics** and streaks never feed cohort health.
- Everything gamified can be turned off in Settings → "Calm mode".

## 4.8 Core component library (`packages/ui`)

Build bespoke, not stock. Documented in Storybook with a11y checks. Components:

Button (primary 3D, secondary glass, ghost, destructive, icon, FAB-write) · Input / Textarea / Select / Combobox / DatePicker · Checkbox / Radio / Switch · Tabs · Dialog / Drawer / Sheet (mobile bottom sheet with drag handle) · Menu / ContextMenu · Toast · Tooltip · **GlassCard** (variants: flat, lifted, hero, glow-state) · **StatusBadge** · **ProgressRing** · **ProgressBar** · **MilestoneStepper** (six stages) · **JourneyMap** (six-node learning path) · **StatCard** · **OutcomeCoverageGrid** (bento) · **ConstellationView** · **EvidenceCard** · **Dropzone** (magnetic hover) · **WritingMeter** · **SaveIndicator** · **GuideOrb** · **NextActionCard** (swipeable) · **PulseFeedItem** · **AchievementToast** · **ReviewQueueRow** · **DecisionPanel** · **CommentThread** · **RealWorldLensBadge** · **CohortHealthDonut** · **SLAGauge** · **DataTable** (virtualised, keyboard-navigable) · **CommandPalette** · **EmptyState** · **Skeleton** · **ConfettiBurst** · **BottomNav** (floating, bounce) · **LiveSessionBar** · **ParticipantSharePanel** / **BeingShownBanner** · **ExercisePad** · **SlideViewer** (pdf.js) · **SpotlightPicker** · **HostConsole** · **ClassRoster** · **ProjectionCanvas** · **ChannelList** / **MessageList** / **MessageComposer** · **ReportDialog** · **LearningTrackCard** · **LessonPlayer** · **QuizCard** · **SandboxBadge** · **AiSlot** (reserved, renders nothing in v1.x).

## 4.9 The Studio Guide (rule-based companion)

A small animated **orb** (cyan→blue→purple gradient, soft glow, subtle eyes-less face-free design) that lives bottom-right on desktop and inside the dashboard header on mobile. It speaks in short, kind, specific lines driven by **deterministic rules** (no generative AI in v1.0), for example: "You are 340 words from your Methodology target. Want to open the workbook?" or "Dr. Mukamana left a revision prompt on Outcome 1.2." It never nags: max 2 nudges per session, snoozeable, disabled in Calm mode. Idle state breathes; thinking/loading state swirls; success state brightens.

## 4.10 Illustration and imagery

Custom filled illustrations in the brand colours (night in the dark theme, day in the light theme) for Home, the journey map, sign-in, empty states, and onboarding: Rwandan hills, houses, papyrus, a river, a field notebook, quadrat frame, wetland reeds, a drone-view of terraced hills. One consistent drawing style, as in the approved screens. Real Rwandan context in all seed content (see 4.13). No stock-photo heroes, no mascots with faces, no 3D blob clip-art.

## 4.11 Screen specifications

For any screen that is part of the approved UI 0.5 set (4.16), its layout wins over the description below.

### My Studio (student)

**Home `/studio`**
- Aurora header with a time-aware greeting using the student's first name and one Kinyarwanda touch ("Mwaramutse, Aline" / "Muraho" / "Mwiriwe"), the weekly writing ring, the week streak, and the Guide Orb.
- **Next Action hero card** (glass, glowing in the colour of its state): one clear task, a primary 3D button, swipe gestures on mobile.
- **Journey Map:** six course nodes along a gently curved path (horizontal scroll-snap on mobile, S-curve on desktop). States: locked (dim, lock icon), active (pulsing glow, ring showing outcome progress), complete (gold-edged, check, constellation star). Tapping a node opens the course sheet.
- **Milestone stepper** for the course the student is working on.
- **Outcome Coverage bento:** rounded tiles per outcome, each coloured by status; empty tiles show a dashed outline and "Add evidence".
- **Feedback strip:** newest staff comments as cards; unread have a glowing dot.
- **Pulse:** opt-in cohort wins as a vertical, snap-scrolling feed on mobile.

**Course `/studio/courses/:code`:** hero with the course gradient tint, modules as expandable glass cards, outcomes as chips with status, deadlines on a mini timeline, the Real-World Lens badge.

**Workbook `/studio/workbook/:id` (focus world):** distraction-free writing column on a deep canvas; a thin top bar with section title, save indicator, word-ring (e.g., "3,420 / 4,000"), pace in words/hour; left outline with maturity chips (Outline, Drafting, Revising, Final); right evidence dock (drag items into text to cite) and comments drawer; **Focus mode** hides everything but text; ambient guide orb is tiny. Offline banner is calm and reassuring. Version history as a timeline scrubber.

**Evidence Board `/studio/evidence`:** bento grid of EvidenceCards with state-coloured glow; filter chips by status; the Dropzone enlarges and glows magnetically when a file drags over the window; upload progress as a ring on the card; CSV preview as a polished mini table; photos as a masonry gallery.

**Feedback `/studio/feedback`:** a conversation-style inbox; revision prompts pinned as "Next step" cards with an "I've updated this" action.

**Portfolio `/studio/portfolio`:** a beautiful gallery of published work and the **Promote to Complete Research Paper** hero. When enabled it glows gold; clicking starts a cinematic sequence: sections lift off, fly together into a page, the page flips to a preview, confetti, then a "Submit for approval" step. Reduced-motion users get a clean step-by-step wizard.

**You `/studio/settings`:** profile, notifications, sessions, MFA, privacy, Calm mode, Reduce effects, Data-saver.

### Review & Operations Studio (staff)

Calmer, denser, faster. Same tokens, less glow, no confetti, no streaks.

- **Overview `/ops`:** CohortHealthDonut (On Track / Needs Conversation / At Risk with counts, click to filter), SLAGauge ("Average turnaround 14 h / Target 24 h"), output totals, "At SLA risk" list.
- **Queue `/ops/queue`:** grouped by course and module; sticky filter bar; row density toggle; keyboard shortcuts (J/K move, V verify, R request revision, F feedback, A assign); split view with artifact or workbook on the left and DecisionPanel on the right; batch select.
- **Cohort `/ops/cohorts/:id`:** roster with milestone mini-bars and health reasons.
- **Student `/ops/students/:id`**, **Analytics**, **Builder** (drag-to-order modules, outcome editor, rubric grid, live preview), **Publications**, **Reports**, **Admin** (users, audit log, settings).
- **Command palette** for jump-to-student, jump-to-course, quick actions.

### Impact `/impact` (funder) and public pages
Clean, light-first, editorial layout using Source Serif 4 for papers, a verification stamp on every published artifact, print stylesheet, Open Graph previews.

## 4.12 Performance, resilience and effects control

- Budgets: student dashboard JS ≤ 250 KB compressed, LCP < 2.5 s on 4G, INP < 200 ms.
- `backdrop-filter` is expensive on low-end phones. Detect via `@supports` and device memory / `prefers-reduced-data`; fall back to solid `--surface` with a border. Settings has **Reduce effects** and **Data-saver** (disables ambient animation, confetti, parallax, blur, and auto-loading of images).
- Ambient loops pause when the tab is hidden or the element leaves the viewport (IntersectionObserver).
- Installable PWA with an offline shell, cached fonts, and an IndexedDB-backed workbook.

## 4.13 Voice, microcopy and content (this is what makes it feel real)

- Warm, plain, specific. Short sentences. Active voice. Encouraging without fake cheer. Examples:
  - Empty evidence board: "Nothing here yet. Your first photo from the field belongs here."
  - Offline: "You're offline. Keep writing — everything is safe on this device and will sync when you're back."
  - Revision: "Dr. Mukamana asked for one change on Outcome 1.2. You've got this."
  - Verified: "Outcome 2.1 is verified. That's real, checked work."
  - Error: say what happened and what to do next; never "Something went wrong".
- Seed data uses realistic Rwandan names, places and subjects: Nyabarongo wetland transects, Akagera savanna quadrats, Volcanoes National Park buffer-zone surveys, Lake Kivu water-quality sampling, Kigali urban green-space policy briefs, terraced hillside soil erosion in the Western Province. Dates, units (metric), time zone Africa/Kigali (CAT). Real-looking CSV columns (`plot_id, lat, lon, species, count, observer, date`).
- **Banned:** lorem ipsum, "Lorem", "John Doe", "Acme", placeholder "Your text here", stock phrases like "Unlock the power of", "Seamless", "Elevate your", "Empower", gradient-purple-hero-with-three-feature-cards layouts, generic SaaS dashboards with identical rounded rectangles, default shadcn look without customisation.

## 4.14 "Does not look AI-generated" checklist (enforced in review)

1. Every screen has a clear visual hierarchy with one hero element and intentional negative space.
2. Cards are not all the same size: use bento grids, varied spans, purposeful asymmetry.
3. Illustrations, icons, motion and copy share one consistent personality.
4. Real content and real data shapes everywhere; no filler.
5. Micro-interactions on every tappable element (hover, press, focus, success).
6. Empty, loading, error, offline and success states are designed, not default.
7. No gratuitous gradients; gradients mean something (progress, growth, achievement).
8. Typography has real rhythm: big confident headings, calm body, tabular numerals.
9. The staff portal feels like a precision instrument, the student portal like an expedition journal.
10. A reviewer who has never seen the code should believe a design studio made it.

## 4.15 Accessibility (WCAG 2.2 AA, build requirement)

Visible 3 px focus ring (`--blue-300` on dark, `#0B6EA8` on light) with 2 px offset; full keyboard paths for the editor, queue, dialogs and drag-and-drop (every drag has a button alternative); live regions for save state, uploads and decisions; chart alternatives as tables; target size 44–48 px; no information by colour alone; zoom to 200 percent without loss; screen-reader labelled progress rings ("Outcome coverage: 7 of 12 verified"); dark and light both audited; reduced-motion honoured.

## 4.16 Interaction standard (UI 0.5)

UI 0.5 is the design the product owner approved as exactly the intended look. Reference files live in `docs/design/ui-0.5`; deviations need the product owner's sign-off. On 22 December 2026 Leandre approved the redesigned studio screens (30 screens) as UI 0.5, the look to build from. The images and source are in the project folder under `design/studio-screens` and go into `docs/design/ui-0.5` when the repository is set up. Where an approved screen and a written design rule differ on look, the approved screen wins. Names, numbers, and dates on the screens are examples, not requirements. The other 20 screens, among them the course page, live session list, student profile, course builder, Learning Space, Impact, public paper, and admin screens, were drawn the same day in the same style and are waiting for Leandre's review. Until then, TDB-002 Part 3.13 and Part 4 of this prompt decide where they differ. Team Chat is not drawn, because it waits for ADR-009. These rules apply to every control in both portals and are implemented once in `packages/ui`.

1. **One primary action per screen.** One filled 3D action; everything else secondary (glass) or ghost. Sign-in has one primary action, **Sign in**; "Forgot password?" and "Use a recovery code" are ghost. The invitation screen has one primary action, **Create my account** (there is no public sign-up).
2. **Labels say what happens.** "Create my account", "Send reset link", "Set password and continue", "Verify outcome", "Request revision", "Submit for review", "Join live session", "Start sharing", "Stop sharing", "Send message", "Mark lesson complete". Never "Submit", "OK", "Click here".
3. **Thumb-sized.** At least 48 × 48 px hit area on touch (icon buttons and nav items included), 8 px minimum gap.
4. **Five states plus focus on every interactive control.**

| State | Look and behaviour |
|---|---|
| Default | Resting fill, border, 4 px depth edge on primary |
| Hover | Lighter fill (about +8%), soft glow ring in the control's colour, lifts 2 px; pointer devices only |
| Pressed | Darker, about 96% brightness, drops 3 px, edge collapses in 90 ms, springs back; applies on pointer down on touch |
| Loading | Inline 18 px spinner, label becomes the progress form ("Creating account..."), control locked (`aria-busy`, taps ignored), width unchanged; calm retry hint after 10 s |
| Disabled | Muted (about .48 opacity, desaturated), no pointer cursor, cannot be activated, `aria-disabled`; the reason is written beside the control, never only in a tooltip |
| Focus | 3 px ring, 2 px offset, always visible |

```css
:root { --target-min: 48px; --state-press-brightness: .96; --nav-bounce: 240ms;
  --state-hover-glow: 0 0 0 4px rgba(88,204,255,.22), 0 8px 24px rgba(28,176,246,.30);
  --state-disabled-opacity: .48; }
.btn { min-height: var(--target-min); min-width: var(--target-min); }
.btn:hover:not([aria-disabled="true"]):not([aria-busy="true"]) { box-shadow: var(--state-hover-glow); transform: translateY(-2px); }
.btn:active:not([aria-disabled="true"]):not([aria-busy="true"]) { filter: brightness(var(--state-press-brightness)); transform: translateY(3px); }
.btn[aria-busy="true"] { pointer-events: none; cursor: progress; }
.btn[aria-disabled="true"] { opacity: var(--state-disabled-opacity); filter: saturate(.5); cursor: not-allowed; }
```

Under reduced motion, Reduce effects, or Data-saver, lift and glow animation are removed; colour and press changes remain so states stay distinguishable.

5. **Floating bottom navigation** (student mobile): a glass pill with Home, Journey, Write (raised centre action), Evidence, You. Selection plays a spring bounce (icon scale 1 → 1.18 → 1, rise 4 px, 240 ms) while the active indicator glides; under reduced motion it is a 160 ms cross-fade. 48 px targets, safe-area insets, hides when the keyboard opens.
6. **Tested:** Storybook interaction tests for every state; Playwright checks target size and the single-primary-action rule (journey J22).

## 4.17 Live Studio (dual mode) and Projection View

The Studio is both a learning studio and a presentation studio. It shares exercise content and slides only; no audio or video.

- **Modes (FR-LIV-001):** Learning (students work, host monitors) and Presentation (host steps through slides, participants follow with a "browse on my own" toggle). The host can switch at any time.
- **Host console (`/ops/live/:id`):** teaching material on the left, class roster with aggregate progress (not started / writing / done) in the centre, spotlight picker, mode switch, projection code and resources on the right. Primary action by state: **Start session** → **Open exercise** → **End session**. No streaks or engagement data.
- **Participant view (`/studio/live/:id`):** exercise pad (the workbook editor in a lighter shell), resources, slide-follow strip. Primary action **Start sharing**, with an unticked "Show my first name" box beside it, then **Stop sharing**. While spotlighted, a calm persistent banner: "You are being shown on the class screen." with a one-tap **Stop sharing**.
- **Projection View (`/live/:id/projection`):** full screen, read-only, 24 px minimum body type, high-contrast theme regardless of user theme, no navigation, toasts or notifications. Shows only the spotlighted exercise surface, a small header, and a status dot. The header carries an anonymous label such as "Participant 7"; the first name appears only if the student agreed when they tapped Share. **[Provisional: awaiting Leandre / CTO]** Supports slide, blank, and class-summary states. Opens with the host's sign-in or a short-lived, view-only, revocable code (128-bit, stored hashed, expires with the session). Never shows email, comments, messages, or engagement data.
- **Privacy rules (hard):** nothing leaves a student's device until they tap Share; consent is per session; only the spotlighted participant streams; frames are ephemeral (memory only), at most 64 KB and 1 per second; stopping removes content at once; snapshots are stored only with host and student agreement; no recording.
- **Resilience:** on a weak connection updates fall back to every 5–10 s; if the live channel fails, local-first writing and saving continue untouched. Designed states: waiting for host, session ended, connection lost, sharing paused. Plan for 60 people and one projector: shared writing needs about 0.5 Mbit/s each way at the 64 KB per second cap, plus slides. Test the venue before the Phase 2 build. Slides are also offered as an offline PDF.
- **Files:** staff upload teaching resources (slides, handouts, datasets, up to 50 MB, PPTX accepted, macro formats rejected) through the evidence pipeline. PDFs view in the browser with pdf.js; PPTX is a download until the conversion worker exists (`DOC_CONVERSION`).

## 4.18 Team Chat (behind a feasibility gate)

Accepted in principle; **build it only after the CTO marks ADR-009 Accepted** (Live Studio engineers' advice on volume, connections, moderation load, cost). The decision is due at the Phase 2 exit; if there is none by then, chat is deferred. Until it is accepted, build nothing. When built: channels (cohort, course, staff-only, session) and direct messages between students of the same cohort, between a student and staff assigned to that cohort, and between staff **[Provisional: awaiting CTO, with OI-06]** (cohort and staff channels first, direct messages later); plain text with a safe Markdown subset, replies, mentions, attachments under the normal upload rules; unread counts; per-channel mute; Calm mode respected; report and hide with audit; retention job (channels 12 months after the cohort ends; direct and staff-only messages 12 months from sending, pending OI-03); included in data export and anonymised on erasure. One primary action in the composer: **Send message**. Staff-only channels show a lock and the caption "Staff only". Messages travel over the user's single event stream; 30 messages per minute per user, 4,000 characters per message.

## 4.19 Staff Learning Space

A staff-only area (reviewer, course lead, admin) with the **graduation-cap** icon, label **Learning Space**, caption "Staff only", in the staff left rail. Tracks of ordered lessons (rich text, files, slides, links) tagged by skill, optional or mandatory, with short knowledge checks and immediate kind feedback. Authoring in `/admin/learning` reuses the course-builder components with versions. A practice **sandbox** cohort of synthetic students lets staff practise reviewing; every queue, analytics query, export, nightly job, and funder view excludes sandbox rows through one shared filter that is tested. The sandbox ships to production, flagged; only demo data stays out. Privacy: knowledge-check scores and optional progress are visible to the learner only; course leads and admins see completion of **mandatory** tracks only; Learning Space data never feeds turnaround, reviewer load, or any performance metric. Staff portal rules apply: no confetti, no streaks. Starter content: "Giving feedback that helps", "Using the review queue", "Protecting student data" (the only mandatory one). Each track has one named owner, still to be filled in (OI-08).

---

# PART 5 — FUNCTIONAL SCOPE (REQUIREMENT IDs ARE BINDING)

This is a summary. The full wording in SRS v1.3 is what counts.

Priority: M = Must, S = Should, C = Could, W = Won't (this release).

**AUTH** — M: email+password sign-in (001), invite-only accounts (002), email verified by accepting the emailed invitation, and verified again only if the address changes (003), reset by single-use time-limited link (004), TOTP MFA mandatory for reviewer, course lead, and admin (005), RBAC roles student/reviewer/course_lead/admin/funder/public (006), temporary lockout after repeated failures with notification (008), staff access by assigned cohort or individually assigned review (011). S: multiple roles per user (007), session list and revoke (009). W: Google/Microsoft SSO for staff (010).

**STU (dashboard)** — M: six-course pathway with state (001), current milestone, deadlines, revision requests and next action (002), verified-outcome percentage (003), words written vs target and pace in words/hour (004), integrated feedback pane (006). S: portfolio-ready artifacts (005).

**WBK (workbook)** — M: Markdown + sanitised HTML editor (001), autosave ≤ 5 s (002), version history and restore: every version for 30 days, then daily, never pruning submitted, verified, or published versions (003), live word counter vs target (004), pace excluding idle > 5 min (005), sections with maturity Outline/Drafting/Revising/Final (006), tables, images, citations, evidence links (007), staff read-only view of assigned cohorts and assigned items with inline comments (009), offline save and sync with visible indicator (010), server-side sanitisation (012). S: citation manager and bibliography (008). W: real-time co-editing (011).

**EVD (evidence)** — M: drag-and-drop upload (001), each artifact tagged to ≥ 1 outcome (002), metadata title/description/type/capture date/optional location (003), allowed types CSV XLSX R RMD PDF DOCX TXT MD PNG JPG HEIC ZIP up to 25 MB, executables rejected (004), malware scan by our own ClamAV before staff see a file, and test data only until it runs (005), coverage view (006), statuses Draft/Under Review/Peer Reviewed/Revision Needed/Verified (007), replace with version retention (009), verified version locked, new version reviewed while the old one stays valid (010). S: CSV table preview and image gallery (008).

**CRS / MIL** — M: six courses (CRS-001), modules with outcomes, word targets, deadlines, resources (002), Real-World Lens badge (004), six milestones in order for each course enrolment (MIL-001), milestone completes only on verified outcomes (002), progress bars for student and staff (003). S: prerequisites e.g. RES 606 needs 101–505 verified (CRS-003).

**FDB (feedback)** — M: inline comments on text ranges and artifacts (001), explicit revision prompts (002), student replies and resubmission (003), thread states open/addressed/resolved (004). S: structured peer feedback setting Peer Reviewed, only on drafts where the course lead enabled it (005).

**REV (staff review)** — M: Evidence Approval Queue grouped by course and module (001), filter/sort by status, student, course, module, age, SLA risk (002), one-step actions Verify / Request Revision / Leave Feedback (003), assignment and reassignment (005), submission and first-response timestamps, turnaround in elapsed hours, weekend pause off by default and labelled when used (006), SLA-risk flag at 80 percent of 24 elapsed hours (007), status colour legend (009). S: batch review (004), plateau flags (008).

**ANL (analytics)** — M: Cohort Health Monitor (On Track / Needs Conversation / At Risk, configurable rules with reasons) (001), average turnaround vs target (002), aggregate output: total words, data artifacts, evidence coverage (003), completion and coverage per cohort/course (005). S: per-reviewer metrics (004), filters (006). C: outputs adopted into live RCIL briefs/community initiatives (007).

Default health rules (configurable): **At Risk** if no activity (writing or evidence upload) for 14 days, or ≥ 2 Revision Needed items older than 7 days, or > 2 weeks behind schedule. **Needs Conversation** if no activity for 7 days, or 1 Revision Needed older than 7 days, or 1–2 weeks behind. Otherwise **On Track**. The nightly job stores class and reason. Streaks are never used.

**ADM** — M: Course and Rubric Builder with no developer needed (001), user invite/deactivate/role/cohort management (003), immutable audit log holding IDs only, with IP addresses in a separate deletable table (005), user data export and erasure/anonymisation (007). S: course versioning, students stay on their version (002), bulk CSV invite (004), configurable SLA/thresholds/limits/templates (006).

**PUB (publishing)** — M: Promote button enabled only when every required outcome in the course is verified (001), compile to HTML + PDF (002), approval by a course lead or admin, never a reviewer (003), portfolio page with a random revocable link, papers listed by default, verified artifacts only with consent **[Provisional: awaiting Leandre / CTO]** (004), public pages never expose private data (005), accreditation and funder exports PDF/CSV, any for admins, own cohorts for course leads (007), funder sees aggregates, approved portfolios, and reports released to them only **[Provisional: awaiting Leandre / CTO]** (008), choice at publishing of whether an anonymised copy may stay after erasure, default no **[Provisional: awaiting CTO with legal counsel]** (009). S: verification stamp (006).

**NTF** — M: in-app + email for new feedback, revision requested, verification, assignment, SLA approaching, invitation, password events (001). S: user preferences (002). C: staff daily digest (003).

**EVD additions (v2.1)** — M: PPTX accepted, macro-enabled formats rejected (011); staff teaching resources up to 50 MB attached to a module or Live Session, read-only for students (012). S: in-browser PDF/slide viewing, PPTX conversion later (013).

**LIV (Live Studio, new)** — M: two modes, learning and presentation, switchable (001); host creates a session for a cohort and module, students join in one tap (002); Projection View mirrors the shared exercise surface within about 2 s (003); host spotlights a participant, slide, blank, or class summary, and only the exercise surface is ever shown, under an anonymous label unless the student agrees to show their first name (004); opt-in sharing per session with Being-shown indicator and instant stop (005); host publishes exercises that become normal workbook content (006); graceful degradation (010); view-only, revocable projection code (012). S: slide follow (007); roster with aggregate progress (008); session record, snapshot only with agreement, no recording (009). C: several projection views (011). W: co-editing (part of 011).

**CHT (Team Chat, new, conditional on ADR-009)** — M: access only to own channels, students only with their cohort and staff assigned to it, enforced in server and database (004); notification preferences, Calm mode, per-channel mute, no read receipts (008); feasibility advice recorded and approved before anything is built, decision due at the Phase 2 exit (009). S: channels and direct messages (001), messages with replies, mentions, attachments (002), near real-time with polling fallback (003), report and hide (005), retention and erasure (006). C: per-session channel (007).

**SLS (Staff Learning Space, new)** — M: staff-only access (001); tracks and lessons tagged by skill (002); progress, mandatory vs optional, completion visibility rules (003); never feeds performance metrics (007). S: authoring without developers (004); knowledge checks (005); practice sandbox (006). C: private badges (008); staff-only live training (009).

**AIR (AI readiness, new; nothing delivered)** — M: one provider-agnostic AI Gateway interface, disabled (001); per-capability, per-role flags, off by default (002); structured text-extractable content and consent flags default off (003); AI output labelled and never verifies or decides (004); audit, rate limit, cost cap reserved (005); change request required to add any AI feature (007). S: service-principal model for a future AI agent (006).

**UI-10 to UI-15, NFR-USE-005 (amended), NFR-USE-007** — see 4.16.

**ENG (engagement, new)** — M: weekly writing ring and week-streak with auto rest week (001), Outcome Constellation and achievements (002), celebration moments (003), Calm mode and Reduce effects and Data-saver settings (004), engagement data private to the student and never used for cohort health (009), solid surfaces with equal contrast where blur is unsupported or effects are reduced (010). S: opt-in Pulse feed (005), rule-based Studio Guide with ≤ 2 nudges per session (006), PWA install and offline shell (007). C: haptics and optional sound (008).


---

# PART 6 — NON-FUNCTIONAL REQUIREMENTS (TARGETS)

| Area | Target |
|---|---|
| Performance | p95 page LCP < 2.5 s on 4G; API p95 < 400 ms reads / 800 ms writes; 200 concurrent users; editor responsive to 20,000 words |
| Availability | 99.5% monthly within 06:00–20:00 CAT (free phase), 99.9% at all hours (paid) |
| Recovery | Nightly backups kept 30 days from the first day with real data; RPO at most 24 h with real data, 1 h on the paid database; RTO 4 h; monthly restore drill |
| Security | OWASP Top 10 and ASVS Level 2 self-assessment; independent penetration test before the pilot **[Provisional: awaiting Leandre / CTO (cost)]** |
| Accessibility | WCAG 2.2 AA |
| Maintainability | ≥ 80% coverage on business logic, 100% of critical paths (auth, access control, review, publish); all schema changes via reversible migrations |
| Privacy | Data minimisation, consent before publishing, erasure within 30 days, geolocation only when the student opts in; no real personal data until legal counsel confirms the hosting location and any registration under Rwanda Law No. 058/2021 (NFR-CMP-006) **[Provisional: awaiting CTO with legal counsel]** |
| Scalability | Scale by configuration; background work in a job queue |
| Real-time | 60-participant Live Session: Projection View p95 < 2 s; chat delivery p95 < 3 s; failure of live, chat, or AI seam never blocks writing, saving, uploading, or review |

---

# PART 7 — ARCHITECTURE AND TECHNOLOGY STACK

**Principles:** modular monolith; boring proven technology; security by default (API *and* database); free vs paid differs by configuration only; field-ready (local-first writing); observable from day one; one source of truth for schemas and types.

| Layer | Choice | Free phase | Paid phase |
|---|---|---|---|
| Web | Next.js 15 App Router, React 19, TypeScript strict | Vercel Hobby | Vercel Pro |
| API | Node 22, NestJS modular monolith, REST, OpenAPI 3.1 | Render free web service | Render paid, always on |
| Jobs | pg-boss (queue in PostgreSQL), runs in the API process, `RUN_JOBS` flag | In-process | Separate worker, which also runs ClamAV |
| Database | PostgreSQL 16, RLS on every user-data table, pooled connections | Neon free (Render's free Postgres expires, avoid) | Neon paid |
| Files | S3-compatible object storage, signed direct uploads | Cloudflare R2 free allowance (MinIO locally) | R2 paid |
| Email | Resend | Free plan | Paid |
| Monitoring | Sentry, structured JSON logs, uptime pings | Free | Paid |
| DNS/edge | Cloudflare | Free | Free/Pro |

**Verify current free-tier limits on each vendor page before Phase 0 and record them in `docs/vendor-limits.md`.**

**Libraries (fixed unless an ADR changes them):** pnpm + Turborepo · Tailwind CSS 4 with tokens as CSS variables · Radix UI primitives (heavily restyled; no stock look) · Motion (Framer Motion) · canvas-confetti · Lucide · TanStack Query · React Hook Form + Zod (same schemas used by API) · TipTap (ProseMirror) with Markdown I/O, Yjs reserved for later · `idb` for IndexedDB · Kysely + kysely-codegen · node-pg-migrate (SQL up/down) · Argon2id · otplib · sanitize-html · pg-boss · `@react-pdf/renderer` for PDFs in Phase 4 (no browser), Chromium worker only if needed later · Storybook · Vitest · Testing Library · Supertest · Testcontainers · Playwright · axe-core · k6 · Lighthouse CI.

**Repo layout:**
```
rcil-learning-studio/
  apps/web  apps/api
  packages/shared (zod schemas, types, permissions.ts)  packages/ui  packages/config
  db/migrations  db/seeds   docs/  e2e/  load/  docker/  .github/workflows
```

**Request path:** browser → Vercel (Next.js) → same-origin `/api/v1/*` rewritten to Render API (no third-party cookies, no open CORS) → session + CSRF check → DB transaction with `SET LOCAL app.user_id, app.roles` so RLS applies → Zod validation → service logic → audit event → typed response. Long work becomes a job; the client listens over SSE.

**Added modules (v2.1):** `live` (sessions, participants, exercises, responses, projection tokens), `chat` (channels, members, messages, reports; not built unless ADR-009 is Accepted), `learning` (tracks, lessons, quizzes, progress, sandbox), `ai` (consents, service principals, disabled gateway). Real-time uses **one Server-Sent Events stream per user** carrying typed events (`notification`, `chat.message`, `live.state`, `live.spotlight`, `live.slide`, `live.status`) with Last-Event-ID reconnect and a polling fallback; client-to-server traffic is REST. In-process fan-out on one instance; PostgreSQL LISTEN/NOTIFY then Redis only when several API instances run. Feature flags: `LIVE_ENABLED`, `CHAT_ENABLED`, `AI_ENABLED` (false).

**Key flows**

1. *Autosave:* every keystroke goes to IndexedDB; after 3 s idle or every 5 s of continuous typing the client PATCHes with the last known `revision`; server returns `409 CONFLICT_REVISION` if stale (client shows a merge dialog, never discards either side); snapshot to `workbook_versions` every 10th save or 2 min of activity; pace from heartbeats (counts only if gaps ≤ 5 min).
2. *Upload:* request slot (validate type/size) → signed URL → direct upload with progress → confirm → job checks content (magic bytes for binary types; valid UTF-8 with no NUL or binary content for CSV, R, RMD, TXT, MD), re-encodes images (strip EXIF unless opted in), scans with ClamAV → `draft` or `quarantined`. Invisible to staff until clean. The free phase accepts test data only; ClamAV on a small paid worker must run before any real student upload. **[Provisional: awaiting Leandre / CTO (cost)]** Never send a student file to a public scanning service.
3. *Review decision (one transaction):* verify / request revision (prompt mandatory) / feedback only; stamps `first_response_at`; updates outcome coverage and milestones; writes audit; notifies student. Allowed for staff assigned to the cohort or the item, and for admins (audited). A verified version is locked; the student may add a new version, and the old one stays valid until the new one is verified.
4. *Promote:* enabled only when every required outcome in the course is verified → student selects sections/artifacts → job renders HTML + PDF → `pending_approval` → course lead or admin approves (never a reviewer) → student consents, picks visibility (private / link / portfolio), and answers whether an anonymised copy may stay after erasure (default no) → public page serves allow-listed fields only.

5. *Live session:* host creates and starts a session → students join (membership checked at connect and on every event) → a student taps Share (consent recorded, `show_name` false unless ticked) → host spotlights → only that client streams exercise-surface frames (≤ 64 KB, ≤ 1/s) → server fans the latest frame out in memory to Projection View subscribers → pause or end deletes frames and revokes projection codes. Others send a progress signal (not started / writing / done) every 10 s.
6. *Chat (only if ADR-009 is Accepted):* REST send → store → push over event streams → unread via `last_read_at`; report and hide by moderators; retention job.
7. *Staff learning:* tracks and lessons authored in the builder → staff progress per lesson → knowledge checks scored on the server, shown to the learner only → mandatory completion view for course leads and admins → sandbox excluded from every real aggregate.
8. *AI gateway:* every future AI call goes through `AiGateway.isEnabled / invoke`; v1.x has only `DisabledAdapter` (returns `AI_DISABLED`); gates are global flag, capability flag, role, user `ai_opt_in`, artifact `ai_processing_allowed`.

**API conventions:** `/api/v1`, plural nouns, UUIDv7 ids, cursor pagination (default 25, max 100), RFC 9457 problem details with `code` and `traceId`, `Idempotency-Key` on retryable writes, UTC ISO timestamps (display in Africa/Kigali), unknown query params rejected.

**Error codes:** LIVE_NOT_ACTIVE, SHARE_NOT_CONSENTED, FEATURE_DISABLED, AI_DISABLED, AUTH_REQUIRED, AUTH_MFA_REQUIRED, FORBIDDEN, NOT_FOUND, VALIDATION_FAILED, CONFLICT_REVISION, RATE_LIMITED, FILE_REJECTED, PREREQUISITE_UNMET, ALREADY_VERIFIED_LOCKED, INTERNAL.

**Endpoint inventory (all under `/api/v1`)**

- Auth: `POST /auth/login`, `/auth/mfa/verify`, `/auth/mfa/enroll`, `/auth/mfa/confirm`, `/auth/logout`, `/auth/password/forgot`, `/auth/password/reset`, `/auth/invitations/accept` (also verifies the email address), `/auth/email/verify` (changed address only); `GET /auth/session`, `GET/DELETE /auth/sessions[/:id]`.
- Users (admin): `GET/POST /users`, `PATCH /users/:id`, `POST /users/bulk-invite`, `POST /users/:id/export`, `DELETE /users/:id`. Cohorts: `GET/POST/PATCH /cohorts`, `GET/PUT /cohorts/:id/staff`.
- Courses: `GET /courses`, `GET /courses/:code`; builder: `POST/PATCH /course-versions`, `POST /course-versions/:id/publish`, CRUD `/modules`, `/outcomes`.
- Student: `GET /me/dashboard`, `GET /me/engagement` (ring, streak, achievements).
- Workbook: `GET /workbooks/:id`, `PATCH /workbooks/:id/sections/:sid`, `GET .../versions`, `POST .../restore`, `POST /workbooks/:id/heartbeat`.
- Evidence: `POST /artifacts/upload-slot`, `POST /artifacts/:id/confirm`, `GET /artifacts`, `GET /artifacts/:id`, `PUT /artifacts/:id`, `POST /artifacts/:id/submit`, `PATCH /artifacts/:id/peer-review`, `GET /artifacts/:id/download-url`, `GET /outcomes/coverage`.
- Review: `GET /review/queue`, `POST /review/items/:id/assign`, `POST /review/items/:id/decision`, `POST /review/batch`.
- Feedback: `GET/POST /comments`, `PATCH /comments/:id`.
- Analytics: `GET /analytics/cohorts/:id/health`, `/analytics/turnaround`, `/analytics/output`, `/analytics/reviewers`.
- Publishing: `POST /publications`, `POST /publications/:id/approve`, `PATCH /publications/:id/visibility`, `POST /publications/:id/revoke`, `GET /me/portfolio`, `POST/DELETE /me/portfolio/link`, `PUT/DELETE /me/portfolio/items/:artifactId`; public: `GET /public/portfolios/:slug/:token`, `GET /public/papers/:token`.
- Reports: `POST /reports`, `GET /reports/:id`, `POST /reports/:id/releases`, `DELETE /reports/:id/releases/:funderId`, `GET /reports/released`. Notifications: `GET /notifications`, `POST /notifications/read`, `PATCH /notification-prefs`, `GET /notifications/stream` (SSE).
- Resources: `POST /resources/upload-slot`, `POST /resources/:id/confirm`, `GET /resources`, `GET /resources/:id/download-url`, `DELETE /resources/:id`.
- Live: `GET/POST /live/sessions`, `PATCH /live/sessions/:id`, `POST /live/sessions/:id/{start,end,mode,join,leave,spotlight,slide,exercises,projection-token}`, `POST/DELETE /live/sessions/:id/share`, `PUT /live/sessions/:id/state`, `PATCH /exercises/:id`, `DELETE /live/projection-tokens/:id`, `GET /live/projection/stream`.
- Chat (only if ADR-009 is Accepted): `GET/POST /chat/channels`, `PATCH /chat/channels/:id/members`, `GET/POST /chat/channels/:id/messages`, `POST /chat/channels/:id/read`, `POST /chat/messages/:id/{report,hide}`.
- Learning (staff): `GET /learning/tracks[/:id]`, `GET /learning/progress`, `POST /learning/lessons/:id/complete`, `POST /learning/quizzes/:id/attempt`, `GET /learning/completion` (mandatory only), authoring `POST/PATCH /learning/tracks|lessons`, `POST /learning/sandbox/reset`.
- AI (reserved): `GET /ai/status`; `PATCH /settings` for `ai.*`; every other `/ai/*` returns `AI_DISABLED`.
- Platform: `GET /healthz`, `GET /readyz`, `GET /audit`, `GET/PATCH /settings`.

---

# PART 8 — DATA MODEL (MINIMUM)

Conventions: UUIDv7 keys, snake_case, `created_at/updated_at timestamptz`, `deleted_at` on user work, `citext` emails, CHECK constraints instead of native enums, FK default `ON DELETE RESTRICT`, **RLS enabled and FORCED on every user-data table**, blobs in object storage (DB holds key, size, type, sha256).

Tables and essential columns:

- `users`(id, email citext unique, full_name, password_hash, email_verified_at, mfa_secret_enc, mfa_enabled, status[invited|active|locked|deactivated], failed_logins, locked_until, last_login_at, deleted_at)
- `user_roles`(user_id, role[student|reviewer|course_lead|admin|funder], granted_by) PK(user_id, role)
- `sessions`(id, user_id, token_hash unique, csrf_secret, ip, user_agent, expires_at, revoked_at, last_seen_at)
- `invitations`, `email_changes`, `password_resets`, `mfa_recovery_codes` (token/code hashes only)
- `courses`(code unique, title, sequence_no 1–6), `course_versions`(course_id, version_no, status[draft|published|retired], prerequisites jsonb), `modules`(course_version_id, position, title, word_target, due_at, real_world_lens), `outcomes`(module_id, code, title, rubric jsonb, required, milestone[literature_review|methodology|data_protocols|analysis_plan|evidence_synthesis|staff_verification])
- `cohorts`(name, starts_on, ends_on, lead_id: main contact only, gives no access), `staff_cohorts`(staff_id, cohort_id, role[reviewer|course_lead], assigned_by) PK(staff_id, cohort_id, role), `enrollments`(user_id, cohort_id, course_version_id, health[on_track|needs_conversation|at_risk], health_reason) unique(user_id, course_version_id), `milestone_progress`(enrollment_id, stage[literature_review|methodology|data_protocols|analysis_plan|evidence_synthesis|staff_verification], completed_at) PK(enrollment_id, stage)
- `workbooks`(enrollment_id, module_id, owner_id, revision, word_count, active_seconds), `workbook_sections`(workbook_id, position, title, maturity[outline|drafting|revising|final], content_md, content_html_clean, word_count), `workbook_versions`(section_id, revision, content_md, saved_by, retained_reason[submitted|verified|published]), `writing_events`
- `artifacts`(owner_id, enrollment_id, title, description, kind, storage_key, size_bytes, sha256, status[uploading|quarantined|draft|under_review|peer_reviewed|revision_needed|verified], current_version, verified_version, peer_review_enabled, captured_at, geo jsonb opt-in, deleted_at), `artifact_versions`, `evidence_links`(artifact_id, outcome_id)
- `review_items`(enrollment_id, artifact_id XOR section_id, assignee_id, submitted_at, first_response_at, decided_at, decision[verified|revision_requested|feedback_only]), `comments`(parent_id, author_id, artifact_id/section_id, range_anchor jsonb, body, kind[comment|revision_prompt|peer_feedback], state[open|addressed|resolved])
- `publications`(enrollment_id, title, html_key, pdf_key, status[rendering|pending_approval|approved|published|revoked], approved_by, consent_at, visibility[private|link|portfolio], share_token_hash, keep_anonymised_copy, anonymised_copy_consent_at), `portfolios`(student_id unique, slug unique, share_token_hash, visibility[private|link], revoked_at), `portfolio_items`(portfolio_id, artifact_id, consent_at) PK(portfolio_id, artifact_id)
- `engagement_weeks`(user_id, week_start, words, sessions, goal_words, rest_week), `achievements`(user_id, code, earned_at), `user_prefs`(calm_mode, reduce_effects, data_saver, pulse_opt_in, sound, haptics)
- **v2.1 additions:** `live_sessions`(cohort_id, module_id, host_id, title, mode[learning|presentation], status[scheduled|live|ended|cancelled], starts_at, started_at, ended_at, current_slide, spotlight_user_id, staff_only), `live_participants`(session_id, user_id, role, joined_at, left_at, share_consent_at, sharing, show_name), `teaching_resources`(uploader_id, module_id, live_session_id, learning_lesson_id, title, kind, storage_key, viewer_pdf_key, size_bytes ≤ 50 MB, sha256, status), `exercises`(session_id, prompt_md, resource_id, word_target, time_box_seconds), `exercise_responses`(exercise_id, user_id, section_id, progress, snapshot_md with snapshot_consent_at), `projection_tokens`(session_id, token_hash, expires_at, revoked_at); (chat tables only if ADR-009 is Accepted) `channels`(kind[cohort|course|staff|direct|session], cohort_id, live_session_id, retention_days, archived_at), `channel_members`(role, muted, last_read_at), `messages`(channel_id, author_id, parent_id, body ≤ 4000, attachments, authored_by, hidden_at), `message_reports`; `learning_tracks`(title, skill_tags, mandatory, version_no, status), `lessons`, `quiz_items`, `lesson_progress`(owner only), `quiz_attempts`(owner only); `ai_consents`(user_id, scope), `service_principals`(reserved, empty). Column additions, all default-off: `cohorts.is_sandbox`, `user_prefs.ai_opt_in`, `artifacts.ai_processing_allowed`, `comments.authored_by`, `workbook_versions.authored_by`. RLS: live and chat rows by membership; learning tables staff-only, progress owner-only plus view `v_mandatory_completion`; frames are never stored.
- `notifications`, `notification_prefs`, `email_outbox`, `export_jobs`, `report_releases`(export_job_id, funder_id, released_by, released_at, revoked_at), `settings`, `consents`, `jobs`, `audit_log`(at, actor_id, action, target_type, target_id, detail; append-only, IDs only; app role has no UPDATE/DELETE), `audit_ip`(audit_id, ip, created_at; deletable)

RLS: students see only their own rows, plus a classmate's draft while `peer_review_enabled` is true; reviewers and course leads see the cohorts they hold in `staff_cohorts`, plus single items assigned to them; admins see all rows and may verify, audited; funders read only pre-aggregated views; no policy = no access. Indexes: open review queue (partial, `decided_at IS NULL`), `(assignee_id, submitted_at)`, `artifacts(owner_id,status)`, `evidence_links(outcome_id)`, `workbook_versions(section_id, revision DESC)`, `comments` by artifact/section, `audit_log(at)` and `(actor_id, at)`, `enrollments(cohort_id, health)`. Review `EXPLAIN ANALYZE` for anything over 100 ms.

**Migration policy:** numbered SQL pairs `NNNN_name.up.sql/.down.sql`; expand-then-contract; CI runs up→down→up on every PR; backup before migrating staging/production; migrations run as a separate pipeline step with an admin role, never at API start-up; `seeds/reference.sql` idempotent (six courses, roles, settings), `seeds/demo.sql` for dev/staging only (one cohort of 21 realistic Rwandan students, 18 on track and 3 needing conversation, 4 reviewers, sample CSV/R/photos, plus 3 test fixtures, one per health class); `seeds/sandbox.sql` runs everywhere, production included; production data never copied to dev; free-tier DB: use pooled URL, pool max 5, retention job for `writing_events` and old versions (never a version whose `retained_reason` is set), encrypted off-site `pg_dump` to R2 (weekly with test data only, every night and kept 30 days from the first day with real data).

---

# PART 9 — SECURITY (BUILD IT IN, NOT ON)

- **Passwords:** ≥ 12 chars, no composition rules, breached-password check (HIBP k-anonymity), Argon2id (start 19 MiB / 2 iterations / 1 lane; tune to 200–400 ms on prod).
- **MFA:** TOTP + 10 hashed recovery codes; secret encrypted with a key held outside the DB; mandatory for reviewer, course_lead, and admin.
- **Sessions:** 256-bit random token, cookie `__Host-rcil_session; HttpOnly; Secure; SameSite=Lax; Path=/`; store SHA-256 only; staff 30 min idle / 12 h absolute; students 7 d sliding / 30 d absolute; rotate on sign-in, privilege and password change; revoke all on reset. Lockout: 5 failures/15 min, doubling; uniform responses that never reveal if an email exists. Invitation 48 h, reset 30 min, single-use, hashed.
- **Authorisation, three layers that must agree:** route guard from `packages/shared/permissions.ts` → object-level check in the service → RLS. Cross-cohort access returns 404, except for a single item assigned for review. Every endpoint has an authorisation-matrix test (generated from permissions; CI fails if an endpoint lacks an entry).
- **Input/output:** Zod on every body/query/param, unknown fields rejected, per-route body limits; parameterised SQL only (string-built SQL is a failing lint rule); workbook HTML sanitised with an allow-list on write *and* render; one audited component may use `dangerouslySetInnerHTML`.
- **Headers:** CSP (`default-src 'self'`, nonce scripts, `connect-src 'self'` plus the object-storage origin, `img-src 'self' data: blob:` plus the object-storage origin, `frame-ancestors 'none'`, `object-src 'none'`; report-only one week then enforce), HSTS 2 years preload, nosniff, strict referrer policy, permissions policy denying camera/mic/geolocation by default. CSRF token header + Origin check. No CORS wildcard. No server-side fetching of user URLs.
- **Rate limits:** per account first: sign-in 10/15 min, reset 5/h, upload slots 60/h. Per IP address, sized for 60 participants and 15 staff behind one address: sign-in 300/15 min, event streams 225, public pages 600/min.
- **Uploads:** extension allow-list **and** content must agree (magic bytes for binary types; valid UTF-8 with no NUL or binary content for CSV, R, RMD, TXT, MD); no SVG/HTML/JS/EXE; random UUID storage keys; private bucket; signed URLs expire in 5 min; non-images served as attachment; ZIP limits (200 entries, 200 MB expanded, depth, no traversal); images re-encoded; quarantine until clean.
- **Public pages:** serialise through an allow-list DTO only; 128-bit tokens stored hashed; revocation effective within 60 s; `noindex` on link-only pages.
- **Supply chain:** lockfile + `--frozen-lockfile`; Dependabot weekly (critical fixed in 48 h); `pnpm audit`, CodeQL, gitleaks, Trivy, licence check in CI; Actions pinned by SHA with least-privilege tokens; branch protection with review and signed commits; SBOM per release; no secrets for fork PRs.
- **Secrets:** none in repo/images/client bundles; only `NEXT_PUBLIC_*` non-sensitive values reach the browser; separate credentials per environment; DB roles `migrator`, `app` (RLS applies, not superuser), `readonly`; rotation schedule and key IDs stored with ciphertext.
- **Logging and audit:** structured JSON with `traceId`; never log passwords, tokens, cookies, request bodies or file contents; audit sign-in/out, failures, MFA, role changes, invitations, decisions, publication approvals, exports, deletions, settings, and out-of-cohort staff access; IDs only, with IP addresses in the deletable `audit_ip` table. Alerts on 401/403/5xx spikes, queue age > 4 h, SLA breaches, backup failures, cert expiry.
- **Privacy:** collect only name, email, cohort, work; consent record on first publish and when visibility widens; export and erasure/anonymisation tools; erasure takes published work and the portfolio offline; an anonymised copy ("Former RCIL trainee") stays only if the student chose it, with consent, when publishing. The audit log (IDs only) and backups up to 30 days old are exempt. **[Provisional: awaiting CTO with legal counsel]**
- **Incident severity:** S1 immediate containment (revoke sessions, rotate keys, disable feature) and legal notification decision; S2 within 4 h; S3 within 3 working days; blameless write-up in `docs/incidents/` within 5 working days.

## PART 9A — AI READINESS (NOTHING DELIVERED IN v1.x)

Make the platform ready for AI, not dependent on it. (1) One door: all AI calls go through `AiGateway`; any other import of an AI SDK or call to an AI host fails lint and the egress test. (2) Off by default: `ai.enabled` and every capability flag are false in every environment; only an admin changes them, audited, after a change request. (3) Consent before content: send nothing unless `user_prefs.ai_opt_in` and, for artifacts, `ai_processing_allowed` are true. (4) Humans decide: no AI principal may verify, request revision, approve, publish, or message students (FR-AIR-004). (5) Label and trace: `authored_by` markers, visible labels, audit event per request, rate limit, cost cap. (6) Minimise and strip identifiers; never train a third-party model on student data. (7) Identity model supports non-human service principals with scoped, revocable credentials; none exist in v1.x. Adding any provider needs privacy review (OI-01), student consent, cost approval, and an ADR.

**Live, chat, and learning security additions:** event subscriptions authorised on connect and on every event, re-checked every 60 s and on removal; projection codes 128-bit, hashed, view-only, expiring with the session; chat bodies sanitised on write and render, no link unfurling; rate limits: chat 30/min, live frames 120/min, event streams 3 per user and 225 per IP; teaching resources and chat attachments use the upload rules in full (PPTX allowed, macro formats rejected, nothing executed server-side); Learning Space invisible to students and funders at route, service, and RLS level; audit live session start/end/spotlight, projection code issue/revoke, chat membership, reports and hides, admin views of mandatory completion, and any AI flag change.

---

# PART 10 — TESTING (ALL OF IT)

| Level | Tools | Target |
|---|---|---|
| Static | TypeScript strict, ESLint (security plugin), Prettier, knip | zero errors |
| Unit | Vitest | business rules (health, SLA clock, word/pace, state machines, permissions, streak/rest-week logic) |
| Component | Vitest + Testing Library + Storybook interaction tests + axe | every `packages/ui` component, light and dark, reduced-motion variant |
| Integration | Supertest + Testcontainers (real PG 16, real migrations) | every endpoint × every role; RLS tested directly as the `app` role |
| Contract | Schemathesis against the OpenAPI file | no violations |
| E2E | Playwright: Chromium, Firefox, WebKit, 360 px mobile | journeys J1–J30 below |
| Visual regression | Playwright screenshots, light and dark, effects on and reduced | reviewed diffs only |
| Accessibility | axe in CI + manual NVDA/VoiceOver pass | zero serious/critical |
| Performance | Lighthouse CI budgets; k6 | budgets in 4.12 and Part 6 |
| Security | matrix tests, injection/XSS suite, upload-abuse suite, session/CSRF suite, ZAP baseline each merge + weekly authenticated scan, independent pen test | no open high/critical |
| Migration | up/down/up in CI; upgrade from previous release snapshot | every migration |
| Resilience | offline/reconnect, cold start, job retry, API killed mid-save | scripted pass |
| Recovery | monthly restore drill | within RPO/RTO |
| UAT | round 1 in staging with test data; round 2 is the pilot, in production on paid plans **[Provisional: awaiting Leandre / CTO (cost)]** | sign-off |

**Journeys** (full wording in TDB 6.2)**:** J1 accept emailed invitation (which verifies the address) → first sign-in → privacy notice; a changed address is verified again · J2 MFA enrolment for reviewer, course lead, and admin, with no way around it · J3 type 500 words, reload, nothing lost · J4 offline typing then sync · J5 two-device conflict dialog · J6 upload CSV + photo, tag outcomes, disallowed file rejected · J7 submit → request revision with prompt → student replies and resubmits · J8 verify → coverage, milestone, SLA and notification update, celebration fires; an admin can verify, audited · J9 reassign review · J10 cohort health counts and reasons match the seed (18 / 3 / 0) and the 3 fixtures · J11 build and publish a course version, existing students stay on old version · J12 promote → reviewer refused, course lead approves → consent → public link → revoke returns 404 · J13 funder sees aggregates only · J14 access sweep, every role × every route · J15 export and erase a user; audit entries hold IDs only, `audit_ip` rows gone · J16 Calm mode / Reduce effects / Data-saver actually disable effects · J17 installable PWA works offline for the workbook · J18 host starts session, student shares, Projection View shows text within 2 s under an anonymous label unless the student ticked "Show my first name", Stop sharing removes it, sharing never starts without the tap · J19 projection code view-only, expires and revocable, cross-cohort join and subscription denied, removal ends stream within 60 s · J20 chat isolation, no direct channel with unassigned staff, staff-only channels hidden, report and hide, attachment rules (only if ADR-009 is Accepted) · J21 Learning Space 404 for students and funders, mandatory completion visible to leads without scores, sandbox excluded everywhere · J22 interaction conformance: one primary action, labels, five states plus focus, 48 px targets, bottom-nav bounce and reduced-motion fallback · J23 AI seam disabled: `AI_DISABLED`, no egress to any AI host, no service principals · J24 direct upload to storage works with the CSP enforced, other outside addresses blocked · J25 staff see assigned cohorts and assigned items only · J26 peer review closed until the course lead enables it for a draft · J27 new version of a verified artifact, old version stays valid until the new one is verified · J28 portfolio opens only through its random link, artifacts only with consent, revoke returns 404 · J29 course lead reports for own cohorts only, funder downloads released reports only · J30 erasure takes published work offline, anonymised copy only where chosen.

**CI gates:** PR: lint, types, unit, component, integration, migration chain, gitleaks, audit, CodeQL, bundle size, Lighthouse CI, Storybook a11y. Merge to main: plus Playwright on 3 engines and ZAP baseline. Staging: smoke, contract fuzz, visual review. Production: CTO manual approval, pre-deploy backup, migrate, post-deploy smoke, auto-rollback if health fails twice.

**k6 scenarios:** 200 concurrent browsing; 60 students typing with autosave for 30 min; 40 simultaneous 10 MB uploads; 15 reviewers on the queue while 100 students submit; one Live Session with 60 participants and one spotlighted at 1 update/s for 30 min (Projection View p95 < 2 s); 100 chat users at 20 messages/min across 10 channels (only if chat is built). Run the browsing, typing, queue, and Live Session scenarios with all clients behind one IP address too. Pass: p95 under targets, errors < 0.5%, no job older than 5 min, DB connections < 80% of limit. Run on staging only.

**Defects:** Critical (data loss, breach) and High (core requirement fails, no workaround) block release; Medium fix before pilot or sign off; Low backlog. The SLA clock must pass every case in TDB 6.7. **[Provisional: awaiting course leads]** Every Must requirement needs a test named with its ID, e.g. `[FR-REV-003]`; CI fails otherwise and generates `docs/rtm.csv`.

---

# PART 11 — HOSTING, ENVIRONMENTS, CI/CD, OPERATIONS

**Environments:** local (Docker compose: Postgres + MinIO) · preview per PR (Vercel preview + shared staging API, Neon branch) · staging · production. Staging and production never share DB, bucket, credentials or email settings. Staging holds test data only, always. The pilot runs in production, after the API and database are on paid plans. **[Provisional: awaiting Leandre / CTO (cost)]**

**Regions:** keep API and DB in the same region nearest Rwanda that the free plans allow (Render Frankfurt, Neon AWS Frankfurt, R2 Eastern Europe hint); record in `docs/infra.md`. The region is not final until counsel answers OI-01 **[Provisional: awaiting CTO with legal counsel]**; until then, use test data only. If counsel does not accept Frankfurt, move to a location counsel accepts before any real data is entered. Do not choose the fallback yourself.

**Vercel:** root `apps/web`, Node 22, `vercel.json` rewrite `/api/v1/:path*` → Render URL, headers in `next.config.ts`, env `API_ORIGIN`, `NEXT_PUBLIC_APP_URL`, `STORAGE_ORIGIN` (for the CSP), `SENTRY_DSN`, protected previews.

**Render:** `render.yaml` blueprint, multi-stage non-root Docker, health check `/healthz` (never leaks secrets). Env: `DATABASE_URL` (pooled), `DATABASE_URL_MIGRATOR` (pipeline only), `SESSION_SECRET`, `ENCRYPTION_KEYS`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `RESEND_API_KEY`, `APP_ORIGIN`, `SENTRY_DSN`, `CLAMAV_HOST` (empty until the paid worker runs; production refuses uploads while it is unset), `RUN_JOBS`, `LOG_LEVEL`, `LIVE_ENABLED`, `CHAT_ENABLED`, `AI_ENABLED` (false), `RESOURCE_MAX_MB_STAFF`, `DOC_CONVERSION`, `SSE_MAX_CONN_PER_USER`. Verify the free plan's limits on simultaneous connections and request duration before Phase 2, schedule an extra keep-alive ping 15 minutes before each scheduled Live Session, and rehearse the venue connection. Free-plan sleep: GitHub Actions keep-alive ping every 10 min 06:00–20:00 CAT (mind the free-hour allowance), a friendly "Waking the studio…" state with retries, and the local-first editor so nothing is lost. This is a testing compromise, not a production design.

**Pipeline:** trunk-based, short-lived `feat/ fix/ chore/` branches, squash merge, Conventional Commits, semver tags. Workflows: `ci.yml`, `deploy-staging.yml`, `deploy-prod.yml` (tag + approval), `nightly.yml` (E2E, ZAP, dependency scan), `backup.yml` (encrypted dump to R2: weekly with test data only, every night from the first day with real data), `keepalive.yml` (free phase only). Deploy order: backup → migrate → API → wait healthy → web → smoke. Rollback: previous image/build; run `down` migration only if the change was not backwards compatible.

**SLOs:** availability 99.5% within 06:00–20:00 CAT (free) → 99.9% at all hours (paid); API latency per Part 6; autosave success 99.9%; review turnaround average < 24 elapsed hours (label any report that uses `sla.pause_weekends`); jobs finish within 5 min for 99%.

**Backups:** DB provider PITR window + weekly encrypted dump (free, test data only) → continuous PITR + nightly dump to a second provider kept 30 days (paid, from the first day with real data); R2 versioning + monthly copy; config in Git; secrets in a vault with two holders; restore test monthly.

**Free → paid migration (plan now, execute later).** Triggers: pilot approved (finish the move before the first real student is invited), sleep complaints, DB/storage > 70%, need PITR/worker/99.9%, free-tier terms change. Order: (1) API to always-on paid instance; (2) database to paid plan via dump/restore in an announced maintenance window, verify counts and checksums, keep old DB read-only for 7 days; (3) dedicated worker with `RUN_JOBS=false` on API and ClamAV, Redis only if needed (steps 1 to 3 are all needed before real student uploads); (4) Vercel Pro if limits/terms require (check commercial-use terms); (5) monitoring/mail upgrades; (6) shared message bus (LISTEN/NOTIFY, then Redis) when more than one API instance runs; (7) PPTX conversion worker (`DOC_CONVERSION=on`). Pre-move: verified backup, staging load test on the paid config, written rollback, DNS TTL lowered 48 h before, named owners, 24 h watch. Maintain `docs/costs.md` with current vendor prices copied on the day, including a line for the malware-scanning worker and one for the penetration test.

**Operations:** weekly Tuesday release, no Friday or deadline-week releases; maintenance Sunday 02:00–04:00 CAT; shared support inbox; runbooks in `docs/runbooks/` (API down, DB unreachable, queue stuck, email failing, storage errors, malware scanner down, restore, run erasures again after a restore, rotate secrets, revoke all sessions, take a publication offline).

---

# PART 12 — DELIVERABLES THROUGHOUT

Working code · migrations and seeds · Dockerfiles and compose · `render.yaml`, `vercel.json` · GitHub Actions · Storybook for `packages/ui` · OpenAPI output · ADRs in `docs/adr/` for every significant decision · `docs/runbooks/` · `docs/infra.md`, `vendor-limits.md`, `costs.md`, `performance.md`, `rtm.csv`, `migration-to-paid.md`, `DECISIONS-PENDING.md` · privacy notice text · admin guide and student guide (2 pages each, plain language) · README with a five-minute local start · brand kit file (`packages/ui/BRAND.md`) recording tokens, voice and illustration rules.

---

# PART 13 — PHASES (STOP AT EACH EXIT GATE)

## Phase 0 — Foundation and design core
Repo, tooling, CI with all gates, local environment, migrations (identity, courses with outcome milestones, enrollments, staff_cohorts, email outbox, audit with audit_ip, settings), RLS helpers and roles, NestJS skeleton (config, logging, errors, rate limits, headers, health, OpenAPI, RLS transaction wrapper), full Identity module (invite, verify, login, reset, Argon2id, breached check, lockout, TOTP + recovery codes with MFA mandatory for all staff roles, sessions, audit), invitation and password emails, shared permissions, **the design system foundation**: tokens, themes (dark/light), glass and glow utilities, fonts, motion tokens, Effects/Calm/Data-saver switches, and the first components (Button with tactile 3D press, Input, Select, Dialog, Toast, GlassCard, StatusBadge, ProgressRing, Skeleton, EmptyState, GuideOrb, DataTable) in Storybook with axe; sign-in, invitation, reset, MFA, settings screens built to the final visual standard; two empty portal shells; deploy to staging (test data only) on Vercel + Render + Neon with Sentry.
**Also in Phase 0 (v2.1):** `AiGateway` interface with `DisabledAdapter`, feature flags, consent and service-principal tables (empty), default-off columns, egress allow-list with no AI host; the UI 0.5 interaction standard (4.16) in `packages/ui` with a story for every state of every control; the approved UI 0.5 screens placed in `docs/design/ui-0.5`, with sign-in, invitation, password reset, MFA, privacy notice, settings, and both empty homes built to match them.
**Exit** (the same list as TDB Part 11):

1. All quality gates in TDB 6.5 are green.
2. J1, J2, J14 (for the routes that exist), J22, and J23 pass on staging.
3. All AUTH and AIR Must items pass, and so does the invitation and password part of FR-NTF-001.
4. The authorisation matrix and RLS tests exist and pass.
5. Staging is reachable over HTTPS with the correct headers and holds test data only.
6. The migration chain (up, down, up) is verified.
7. Storybook shows every state of Button, Input, Select, Switch, and Dialog actions.
8. Screenshots of sign-in and both portal shells in both themes pass the look-and-feel checklist.

## Phase 1 — Student core (My Studio)
Migrations for workbooks, evidence, engagement, consents. Scope: all STU, WBK, EVD, CRS, and ENG Must items; FR-STU-006, FR-WBK-009, and FR-EVD-012 are checked at the Phase 2 exit. Course pathway and JourneyMap, Course page with Real-World Lens. Workbook (TipTap, sections with maturity, word ring, pace, history, comments drawer read-only, tables/images/citations), local-first sync with conflict dialog and SaveIndicator, sanitisation + XSS suite. Evidence Board (bento, magnetic Dropzone, signed uploads, validation/scan job, tagging, CSV preview, gallery, replace with versions, coverage grid). Student Home with greeting, weekly ring, week streak, NextActionCard, Journey, Milestone stepper, Outcome bento, Feedback strip. Engagement: constellation, achievements, celebrations, Calm mode, Reduce effects, Data-saver. PWA offline shell. Demo seed with realistic Rwandan content (21 students plus 3 fixtures). Test data only. **Also (v2.1):** teaching-resource upload (FR-EVD-011 to 013), in-browser PDF viewer, floating bottom navigation with bounce and a "Live now" slot on Home.
**Exit** (the same list as TDB Part 11):

1. J3, J4, J5, J6, J16, J17, J24, and J22 for the student portal pass on Chromium, Firefox, WebKit, and a 360 px viewport.
2. All STU, WBK, EVD, CRS, and ENG Must items pass, except FR-STU-006, FR-WBK-009, and FR-EVD-012, which are checked at the Phase 2 exit. The verification and publication celebrations of FR-ENG-003 are tested in Phases 2 and 4.
3. The upload abuse suite passes, including PPTX, macro formats, text types, and the malware test file.
4. Lighthouse and bundle budgets are met on the dashboard and workbook.
5. axe is clean, including the resource viewer.
6. A recorded walkthrough shows a new student signing in, opening the workbook, and uploading evidence within 10 minutes (NFR-USE-002).
7. The look-and-feel checklist passes.

## Phase 2 — Staff core (Review & Ops)
Scope: all REV, FDB, MIL, NTF, and LIV Must items, plus the checks for FR-STU-006, FR-WBK-009, and FR-EVD-012. Review, comments, milestone, notification migrations with RLS by `staff_cohorts` and assigned item. Queue (grouped, filters, SLA risk, assignee), split-view review with DecisionPanel and keyboard shortcuts, batch actions, decision state machine (all legal/illegal transitions tested), SLA clock, milestone rules, feedback (inline comments, revision prompts, replies, thread states, peer feedback), assignment, all remaining notification events by email and in-app (bell and inbox) + SSE, preferences, staff shell with command palette, student Feedback pane completed, optional Pulse feed. **Also (v2.1): the Live Studio** (4.17): venue connection tested before the build, migrations with RLS, host console, participant view, spotlight, Projection View with view-only code, exercises, roster, Presentation mode, polling fallback, session record; collect the engineers' written advice on Team Chat into ADR-009 (Proposed) and build nothing for chat. The CTO decides at this exit.
**Exit** (the same list as TDB Part 11):

1. J7, J8, J9, J18, J19, J25, J26, and J27 pass.
2. All REV, FDB, MIL, NTF, and LIV Must items pass, and so do FR-STU-006, FR-WBK-009, and FR-EVD-012.
3. State machine unit tests cover every legal and illegal transition.
4. The SLA clock passes every case in TDB 6.7.
5. The verification and milestone celebrations of FR-ENG-003 are tested.
6. The queue stays under 400 ms p95 with 2,000 seeded items.
7. k6 scenario (e) passes, with the Projection View under 2 s at p95.
8. A rehearsal in a real venue with a projector is logged in docs/performance.md, and the Projection View passes the contrast and 24 px type checks.
9. The authorisation matrix is extended and green.
10. The CTO has recorded the Team Chat decision in ADR-009. Without an approval, chat is deferred.

## Phase 3 — Insight and Admin
Nightly cohort-health job (rules from settings, reasons stored), analytics read models, Overview with CohortHealthDonut and SLAGauge, analytics with table alternatives, Course and Rubric Builder with versioning, user admin with bulk CSV invite, audit viewer, settings, data export and erasure. **Also (v2.1):** the Staff Learning Space (4.19) with sandbox and one shared sandbox filter; Team Chat (4.18) **only if ADR-009 was Accepted at the Phase 2 exit**, otherwise it is deferred: report and build nothing.
**Exit** (the same list as TDB Part 11):

1. J10, J11, J15, and J21 pass, and J20 if chat was approved.
2. All ANL, ADM, and SLS Must items pass, and CHT Must items if chat was approved.
3. Health counts match the seeded fixtures exactly.
4. Changing a threshold in settings changes the next job run.
5. Learning scores are unreadable by course leads and admins in an RLS test.
6. Erasure leaves no personal data in the database, storage, or application logs, proved with a scripted search that also covers messages and learning records. Two things are exempt: the audit log, which holds IDs only, and backups up to 30 days old. **[Provisional: awaiting CTO with legal counsel]**

## Phase 4 — Publishing and Impact
Promote flow with the cinematic sequence (and reduced-motion wizard), compile + render HTML/PDF job (PDF tooling is added here), approval by course lead or admin, consent, visibility, the anonymised-copy choice, share tokens, portfolio artifacts with consent, public portfolio and paper pages (print CSS, Open Graph, verification stamps), Impact portal, accreditation and funder reports (PDF/CSV) with release to funders by admins, erasure of published work.
**Exit** (the same list as TDB Part 11):

1. J12, J13, J28, J29, and J30 pass.
2. All PUB Must items pass.
3. A test proves that public responses contain no email, internal comment, or unverified artifact, and no artifact without consent.
4. Revoked links return 404 within 60 seconds.
5. Generated PDFs open correctly and meet accessibility tagging basics.
6. The first-publication celebration of FR-ENG-003 is tested.

## Phase 5 — Hardening, pilot, go-live
All journeys J1–J30 (J20 only if chat was built), live/chat/learning security suites, AI egress test, venue rehearsal, confirmation that the Team Chat decision is recorded; full security plan; pen-test brief, then the independent penetration test with findings closed **before the pilot**; k6 scenarios and tuning; manual accessibility audit on ten key screens; resilience drills; restore drill; runbooks, guides, `migration-to-paid.md`; production API and database moved to paid plans, ClamAV worker and nightly backups running; **[Provisional: awaiting Leandre / CTO (cost)]** complete the go-live checklist in TDB Appendix B, items 1 to 28 (all Must requirements accepted, zero critical/high defects, pen test closed, ASVS L2 self-assessment, CSP enforced, MFA enforced for all staff, Live Studio rehearsed in the real venue, chat decision recorded, mandatory staff tracks approved, AI seam verified disabled, load test passed, a11y done, nightly backups and restore proven, alerts firing, secrets rotated from staging values, privacy notice and consent approved by legal, hosting location confirmed by counsel, ClamAV running, domain/TLS/SPF/DKIM/DMARC, support inbox live, rollback rehearsed, pilot cohort imported); production deploy with approval; two-week pilot in production; CTO go-live record.
**Exit** (the same list as TDB Part 11):

1. Before the pilot: counsel has confirmed the hosting location, the production API and database are on paid plans, ClamAV and nightly backups are running, and penetration test findings are closed. **[Provisional: awaiting Leandre / CTO (cost)]**
2. There are no open critical or high defects.
3. Every Must requirement in scope has a passing tagged test or a signed manual record.
4. The go-live checklist is complete.
5. The two-week pilot in production is signed off.
6. The CTO signs the go-live record.

---

# PART 14 — DEFINITION OF DONE (EVERY TASK)

1. Requirement ID cited and behaviour matches the SRS.
2. Tests named with the ID, passing in CI, failing without the change.
3. Authorisation enforced and tested at guard, service and database level.
4. Migration reversible and chain check green.
5. UI uses tokens only; works at 360 px, in dark and light, keyboard-only, reduced-motion, Reduce-effects and Data-saver; passes axe; passes the 4.14 checklist; follows the 4.16 interaction standard (one primary action, labels that say what happens, 48 px targets, five states plus focus).
6. No new lint, type, audit or secret-scan findings; no sensitive data in logs; audit event where required.
7. Docs updated (OpenAPI, ADR, runbook, brand kit as relevant).
8. Reviewed, squash-merged with a Conventional Commit referencing IDs, verified on staging.

---

# PART 15 — REUSABLE SUB-PROMPTS

**PR review:** Review this PR as a senior engineer, security reviewer and product designer. Check: scope vs cited IDs; authorisation at all three layers; validation and output encoding; migration safety; tests that fail without the change and cover failure paths; token compliance, states (empty/loading/error/offline/success), motion and accessibility; sensitive logging; N+1 and missing indexes; the 4.14 look-and-feel checklist. Output blocking issues, suggestions, questions, each with file/line and a proposed fix.

**Security audit of a module:** Audit module [name] against Part 9 and OWASP ASVS L2. For every endpoint list allowed roles, then try to break it: other roles, other cohorts, missing/forged CSRF, replayed tokens, malformed or oversized bodies, injection strings, races on state changes. Report ID, severity, evidence, exploit steps, fix. Write failing tests first, fixes second.

**Tests for a requirement:** For [ID], write happy path, boundaries, invalid input, denied roles, concurrency, and accessibility behaviour. Name tests with the ID in brackets, use factories, show them failing first.

**Bug fix:** Bug: [description, steps, traceId]. Reproduce with a failing test at the lowest level, explain the root cause in 2–3 sentences, fix the cause, search for the same flaw elsewhere, add `docs/incidents/` note if users were affected.

**Design fidelity pass:** Review screens [list] against Part 4: tokens, 4 px grid, type scale, status colour+icon pairing, focus states, empty/loading/error/offline/success states, dark and light, 360 px, motion table, effects fallbacks, microcopy voice, and the 4.14 checklist. List deviations with screenshots, fix without changing behaviour, introduce no new colours, fonts or components.

**Live/chat/AI privacy review:** Review [feature] for: content leaving a device without consent; anything shown on the Projection View beyond the exercise surface; membership checks on every stream event; retention and erasure coverage; sandbox rows leaking into real aggregates; any AI call, SDK, or host outside `AiGateway`; any AI path that could verify or decide. Report ID, severity, evidence, fix; write failing tests first.

---

# START NOW

1. Read this entire prompt, `docs/SRS.md`, `docs/TDB.md`, and `docs/DECISIONS-PENDING.md`.
2. Reply with: (a) a short summary of your understanding of the product and the design direction in your own words, (b) your assumptions and open questions ranked by risk, (c) your Phase 0 plan with the list of pull requests, and (d) three design decisions you want me to confirm (for example: orb behaviour, journey-map shape, celebration intensity), and (e) your questions for the Live Studio engineers about Team Chat for ADR-009 (message volume, connection limits on the free plan, moderation load, cost), plus how you would keep the Projection View under 2 s on a weak venue connection.
3. **Do not write code until I confirm.**
