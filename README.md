# Tributary

Live (pilot): https://tributary-theta.vercel.app

Strategy, impact and grant management for nonprofits of any size. Freemium SaaS.

> "Every effort flows to your mission." Tributary is a working name.

## What's in the MVP

| Module | What it does |
| --- | --- |
| **Strategy** | Multi-year strategic plans with priorities (pillars), a visual strategy map, plan-level progress vs. time elapsed, discussion/annotations |
| **Objectives & OKRs** | Objective hierarchy (team objectives align under org objectives), key results with start/target/current, check-ins with confidence and notes, automatic health (on track / at risk / off track), 6 mission-driven OKR templates |
| **Programs & impact** | Programs with a logic model (inputs → activities → outputs → outcomes → impact), output/outcome/impact metrics with time-series entries; a metric can feed a key result automatically |
| **Grants & funders** | Funder CRM, grant pipeline (prospect → applied → awarded/declined), deliverable and report deadlines, links to programs and objectives, printable funder impact report |
| **Team work** | Cross-department task board, filtered by team or "my tasks", each task linked to an objective or program |
| **Board portal** | Read-only plan and outcomes view for board members, governance tasks, latest discussion, print-friendly |
| **Dashboard** | Strategy progress, objective health, grant totals, upcoming deadlines, outcomes, my tasks, activity feed |
| **Accounts** | Email/password auth with DB sessions, multiple orgs per user, invitations by link, roles (Owner, Admin, Member, Board, Viewer), guided onboarding |
| **Freemium** | Seedling (free), Growth ($39/mo), Impact ($129/mo) with enforced limits on seats, plans, objectives, programs and grants |

## Stack

- Next.js 15 (App Router, Server Components, Server Actions), React 19, TypeScript
- PostgreSQL + Prisma 6
- Tailwind CSS 4, no UI kit; charts are hand-rolled SVG (no chart dependency)
- Vitest for unit tests

Multi-tenancy: every row carries `orgId`; every query and mutation is scoped through `getOrgContext` / `requireCap` in `src/lib/tenancy.ts`, and foreign keys submitted by forms are re-checked against the org.

## Run locally

```bash
cp .env.example .env            # set DATABASE_URL
npm install
npx prisma db push              # or: npm run db:migrate
npm run db:seed                 # optional demo org
npm run dev
```

Demo logins (after seeding): `demo@tributary.app` / `demo1234` (owner), `board@tributary.app` / `demo1234` (board member).

## Environment

| Var | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (pooled is fine) |
| `DATABASE_URL_UNPOOLED` | Direct connection used by migrations (Neon sets this; locally use the same value as `DATABASE_URL`) |
| `APP_URL` | Public URL, used in invite links (optional; falls back to request host) |
| `BILLING_MODE` | `manual` lets owners switch plans without payment (default in dev); `disabled` blocks it (default in production until Stripe is connected) |
| `ANTHROPIC_API_KEY` | Turns on AI: reading prior plans, follow-up questions, AI-written development plans and revisions. Without it, plans come from the rule-based playbook. AI use is capped per plan tier (50 / 600 / 2,500 credits a month). |
| `OPENAI_API_KEY` | Alternative AI provider. Used when no Anthropic key is set (an OpenAI key pasted into `ANTHROPIC_API_KEY` is also detected). `OPENAI_MODEL` overrides the default `gpt-6.2-sol`; `AI_PROVIDER=openai` or `anthropic` forces one when both keys are set. |

## Not built yet (next modules)

- Stripe checkout and customer portal for paid tiers
- Transactional email (invites, deadline reminders, weekly digest)
- Volunteer management (skills matching, hours, volunteer impact)
- Donor stewardship (donations linked to goals, personalized donor impact reports)
- Integrations (CRM sync: Salesforce NPSP, Bloomerang, Little Green Light; CSV import)
- Real-time collaboration, audit log export, SSO, 2FA, password reset

## Deploy (Vercel + Neon Postgres)

1. In the Vercel project, Storage → Create Database → Neon (free) with env prefix `DATABASE`; it sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
2. Vercel: import this GitHub repo (framework: Next.js). Add env vars `APP_URL` (your Vercel URL) and, while testing without Stripe, `BILLING_MODE=manual`.
3. Vercel runs `npm run vercel-build`, which applies Prisma migrations and builds.
4. Optional demo data: `DATABASE_URL=... npm run db:seed` from your machine.
