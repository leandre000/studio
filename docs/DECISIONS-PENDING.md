# Decisions pending

Date: 22 December 2026. Applies to SRS v1.3, TDB v1.3, and Master Build Prompt v2.2.

Leandre accepted the recommended working choices on 22 December 2026. Items stay on this list until the named owner confirms them. When one is confirmed, remove its **[Provisional: awaiting ...]** marks from the three documents and delete its row here.

**Needed first, because Phase 0 builds on them:** C1, C2, C3, and OI-01. For OI-10, the look is approved and only the product owner's name is needed.

| Item | Owner | Decision | What the documents assume now | What breaks if the answer differs |
|---|---|---|---|---|
| C1 | Leandre / CTO | Order of precedence | SRS behaviour, TDB implementation, Prompt visual design | The rule in all three documents and every conflict settled by it would need another look |
| C2 | Leandre / CTO | Who must use MFA | All reviewers, course leads, and administrators | If only administrators: sign-in rules, J2, and the staff onboarding steps change, and unpublished student work has weaker protection |
| C3 | Course leads, CTO | How milestones are counted | One set of six for each course enrolment | If one set per student: the milestone tables, progress bars, health rules, and dashboard change. Costly after Phase 0, because the tables are built then |
| C4 | Leandre / CTO | Portfolio address and contents | Random revocable link; papers by default; artifacts only with consent | If a public named address: the route, link table, and privacy text change |
| C5 | CTO with legal counsel | Published work after erasure | Taken offline unless the student chose an anonymised copy | If copies always stay: consent text, erasure job, and J30 change, and counsel must agree |
| C6 | CTO with legal counsel | Audit log and IP addresses | IDs only for 7 years; IP addresses in a separate table, deleted on erasure. **Maximum period for IP addresses: ____________** | If counsel wants a shorter audit period, or a fixed IP period: the retention job and SRS 6.2 change. Without a fixed period, addresses of users who are never erased are kept |
| C7 | Leandre / CTO (cost) | Malware scanning | ClamAV on a small paid worker before real uploads; test data only until then | If the worker is not funded: the pilot cannot accept real student files |
| C8 | Leandre / CTO (cost) | Where the pilot runs | Production, on a paid API and database | If on free plans: sleep, backup, and connection limits apply to real students, and the availability and recovery targets no longer hold |
| C9 | Leandre / CTO (cost) | When the penetration test happens | Before the pilot, findings closed | If after the pilot: real student data is used on an untested system, and NFR-SEC-007 and go-live item 3 change |
| C10 | Leandre / CTO | Names on the projector | Anonymous label; first name only if the student agrees at Share | If names by default: the consent step, J18, and the privacy notice change |
| C11 | CTO, with OI-06 | Student and staff messages | Only with staff assigned to the student's cohort | If any staff: the chat access rules and J20 change. No effect if chat is deferred |
| C12 | Leandre / CTO | Who gets reports | Admins any; course leads own cohorts; funders only released reports | If course leads may release to funders, or funders see all: the release table, permissions, and J29 change |
| C13 | Course leads | How the 24-hour target counts | Elapsed hours, weekends included | If working hours: the clock, the at-risk flag, the test cases, and all turnaround reports change |
| OI-01 | CTO with legal counsel | Hosting location and registration | Frankfurt is planned; no real personal data until counsel confirms | If counsel requires another location: the API, database, and storage move before real data is entered. Phase 0 can continue with test data |
| OI-02 | CTO with course leads | Health rules | TDB 2.4 defaults; uploads count as activity | If changed: settings only, no rebuild. To be reviewed after the pilot |
| OI-03 | CTO, with RCIL leadership | Retention table (SRS 6.2) | The table as written, to be approved before Phase 3 | If changed: retention jobs, consent text, and the privacy notice change |
| OI-06 | CTO with engineers | Team Chat | Not built until approved; deferred if no approval by the Phase 2 exit | If approved: chat is built in Phase 3, with cohort and staff channels first |
| OI-08 | Course leads | Learning track owners | Three tracks. **Owners: ____________, ____________, ____________** | Without owners the Learning Space opens empty, and the mandatory data-protection track cannot be approved for go-live |
| OI-09 | CTO with course leads | Venue | 60 people, one projector, about 0.5 Mbit/s each way plus slides | If larger or on a weaker connection: per-IP limits, the load test, and the live design need another look before the Phase 2 build |
| OI-10 | Product owner: ____________ | Who the product owner is, and whether the 20 later screens are approved | The look is settled: Leandre approved the 30 redesigned screens on 22 December 2026. Another 20 were drawn the same day in the same style and have not been reviewed | If the product owner is someone other than Leandre, they should confirm the screens (UI-15). Phase 0 does not use the 20 later screens, so changes to them cost nothing until Phase 1 |
| SRS approval | Approvers: ____________, ____________ | Sign-off of SRS v1.3 | Status is Pending | Until it is signed, changes can still go into v1.3. After that, each one needs a change request |

OI-04 (no co-editing) and OI-05 (no single sign-on) are settled for v1.0. OI-07 needs no answer until someone proposes an AI feature.
