<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/rcil-logo-on-dark.png">
  <img src="docs/brand/rcil-logo.png" alt="RCIL, Research Companionship and Intelligence Lab" width="360">
</picture>

# Learning Studio

Where RCIL's students learn research by doing it. They write, collect evidence from the field, get feedback, and turn checked work into a paper and a portfolio.

- **Students** follow a journey through six courses. They write with or without internet, and see their progress.
- **Staff** answer their work, teach live classes, write courses, and learn in a space of their own.
- **Administrators** invite people, set the rules, and see who did what.
- **Funders** see totals and published work, never private drafts.

Accounts are by invitation. The studio is being tested with made-up people. [What is left before real students come](docs/go-live-checklist.md).

![The students' home page](docs/design/ui-0.5/images/Home.webp)

## Start it on your computer

To only run it, you need nothing but Docker: `scripts/studio.sh start` ([more](docs/own-server.md)).

To work on it, you need [Node 24](https://nodejs.org), [Docker](https://docs.docker.com/get-docker/) and [pnpm](https://pnpm.io/installation).

```sh
pnpm install
cp .env.example .env
pnpm run setup     # the database, with made-up people and courses
pnpm first-admin --email you@example.org --name "Your name"   # prints a link to choose a password
pnpm dev:api       # http://localhost:4000/healthz
pnpm dev:web       # http://localhost:3000, in a second terminal
```

| Command          | What it does                                                   |
| ---------------- | -------------------------------------------------------------- |
| `pnpm check`     | Format, lint, types, unused code and tests                     |
| `pnpm e2e`       | Walks through the whole studio in Chromium, Firefox and WebKit |
| `pnpm storybook` | Shows the colours, controls and parts                          |
| `pnpm run reset` | **Wipes the local database** and sets it up again              |
| `pnpm db:types`  | Brings the types up to date after a change to a migration      |

Before the first browser tests, run `pnpm --filter @studio/e2e exec playwright install` and `pnpm --filter @studio/ui exec playwright install chromium`. Stop `dev:api` and `dev:web` first, because the tests use the same ports. The tests start a PostgreSQL of their own in Docker. To use another server, set `TEST_DATABASE_ADMIN_URL`.

## How it is built

| Folder            | What it holds                                                          |
| ----------------- | ---------------------------------------------------------------------- |
| `apps/web`        | The website: Next.js, installable on a phone                           |
| `apps/api`        | The API: NestJS. Each address says who may call it and what it accepts |
| `db`              | PostgreSQL migrations, and the tests that prove who can read what      |
| `packages/ui`     | Colours, type and controls                                             |
| `packages/shared` | What the website and the API both need to know                         |
| `e2e`             | Tests in a real browser, for speed, load and security                  |
| `docker`          | Containers for the API, the website and the local database             |

## Read more

- **Use it:** [guide for students](docs/guides/students.md), [guide for administrators](docs/guides/administrators.md)
- **Run it:** [hosting](docs/infra.md), [when something goes wrong](docs/runbooks/README.md), [moving to paid plans](docs/migration-to-paid.md)
- **Understand it:** [requirements](docs/spec/SRS.md), [technical design](docs/spec/TDB.md), [choices and their reasons](docs/decisions.md), [open choices](docs/DECISIONS-PENDING.md)
- **Trust it:** [security](docs/security/self-assessment.md), [accessibility](docs/accessibility.md), [speed and load](docs/performance.md), [each requirement with its tests](docs/rtm.csv)

## Change it

Every change is a pull request that names a requirement or a decision, with [Conventional Commits](https://www.conventionalcommits.org). Tests carry the requirement they prove, such as `[FR-AUTH-011]`. Use made-up data only, and never put a secret in the code.
