# ADR-009: Team Chat

**Status:** Proposed. Nothing is built. **Decides:** the CTO, by the Phase 2 exit (FR-CHT-009, OI-06). Without a decision by then, chat is deferred, and nothing else changes.

**Written by:** Claude, from what was learned while building the Live Studio. The documents ask for the advice of engineers, so somebody of RCIL has to read and confirm it.

## The question

Should the studio get channels and direct messages (FR-CHT-001 to 008)?

## What we know

**Feasible.** Channels, unread counts, reports and hiding are ordinary tables and access rules. The rules for who may see what are the hard part, and the live sessions already need similar ones.

**Volume.** The documents plan for 100 people who send 20 messages a minute in 10 channels. Nobody has measured what RCIL's students would really write.

**Connections.** The documents plan one open connection for each person. On Vercel, each of those keeps a paid function running, so the studio has none. It asks again and again instead, as live sessions do. With 100 people who look every five seconds, that is 1,200 requests a minute, or 72,000 an hour, for chat alone. The free plan does not carry that every day. A server that is always on, or a messaging service, costs money and another contract about personal data.

**Moderation.** Any member can report a message, and course leads or administrators have to look at reports. Somebody has to be named for that, also on evenings and weekends. Direct messages between students, and between a student and staff, need the most care.

**Privacy.** Messages are personal data. How long they are kept (OI-03), the export and the erasure have to cover them, and the privacy notice has to say so before the first one is sent.

**What exists already.** Feedback, comments beside a text, answers to them, and notifications cover everything that is about a student's work.

## Options

1. **Defer.** Look at it again after the pilot, when it is known what people miss.
2. **Channels only.** One channel for each cohort and one for staff, without direct messages, asking every few seconds. Needs a paid plan and a moderator.
3. **Everything in FR-CHT.** Needs a server that is always on as well.

## Advice

Option 1. The work of the pilot does not depend on chat, and it brings a daily duty and a cost before anybody has asked students about it.

## Decision

Open.
