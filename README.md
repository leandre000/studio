# RCIL Learning Studio

A research workbench for RCIL trainees. They write, collect field evidence, get feedback and turn verified work into a public portfolio. Staff review the same work through a queue with a 24-hour target.

What the requirements ask for is built, except for Team Chat, which waits for a decision, and a few optional things. **It is not ready for real students yet:** `docs/go-live-checklist.md` says what is left.

## Start in five minutes

You need Node 24, Docker, and pnpm (run `corepack enable` once, or `npm install -g pnpm`).

```sh
pnpm install
cp .env.example .env
pnpm run setup   # starts PostgreSQL 18, creates the roles and tables, adds the six courses and demo content
pnpm check       # format, lint, types, unused code, tests
pnpm first-admin --email you@example.org --name "Your name"   # prints a link to choose a password
pnpm dev:api     # http://localhost:4000/healthz and /api/v1/openapi.json
pnpm dev:web     # http://localhost:3000, in a second terminal
```

`pnpm run reset` wipes the local database and sets it up again. `pnpm db:rollback` reverses the latest migration. After changing a migration, run `pnpm db:types` so the API's queries match the tables.

The component tests need a browser once: `pnpm --filter @studio/ui exec playwright install chromium`.

`pnpm e2e` builds the API and web app, then walks through signing in as a person would, in Chromium, Firefox and Safari's engine, then checks speed and size. It uses the development ports, so stop `dev:api` and `dev:web` first. It needs `openssl`, and the browsers once: `pnpm --filter @studio/e2e exec playwright install`. For a quick run, add `--project desktop`.

The tests start their own PostgreSQL in Docker. To use a server you already have, set `TEST_DATABASE_ADMIN_URL` to an administrator URL. Each run creates and drops its own database.

## What is where

| Folder                      | What it holds                                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `apps/api`                  | The API. Every route is declared with `@Endpoint`, which sets who may call it, what it accepts and how it is documented |
| `apps/web`                  | The website. Pages are in `app`, and only talk to the API through `lib/api.ts`                                          |
| `packages/ui`               | Colours, type, controls and display parts. `pnpm storybook` shows them in both themes                                   |
| `packages/shared`           | Roles, permissions, error codes and other values the API and web app share                                              |
| `packages/config`           | Shared TypeScript and ESLint settings                                                                                   |
| `db`                        | SQL migrations, seeds, and the tests that prove who can read what                                                       |
| `e2e`                       | Journeys through the whole system in a real browser                                                                     |
| `docs/spec`                 | Requirements (SRS), technical design (TDB) and the build prompt                                                         |
| `docs/design/ui-0.5`        | The screens to build from. The HTML is a reference, not app code                                                        |
| `docs/infra.md`, `runbooks` | The test site, its secrets, and what to do when something goes wrong                                                    |
| `docs/go-live-checklist.md` | What is done and what is left before real students come                                                                 |
| `docs/guides`               | Two pages each for students and administrators                                                                          |
| `docs/migration-to-paid.md` | How to move from the free test site to production, with `costs.md` and `vendor-limits.md`                               |
| `docs/rtm.csv`              | Every requirement with its tests. `pnpm requirements` writes it                                                         |
| `docs/decisions.md`         | Choices made while building, with reasons                                                                               |
| `docs/DECISIONS-PENDING.md` | Choices still waiting for a named owner                                                                                 |

## How we work

- Requirements decide behaviour, the technical design decides implementation, and the build prompt decides the look.
- Every change goes through a pull request that names a requirement ID or a decision. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).
- Tests are named with the requirement they prove, such as `[FR-AUTH-011]`.
- Test data only, in every environment, until legal counsel confirms where data may be hosted (OI-01).
