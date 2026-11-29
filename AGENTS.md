# price-memo

## Project source of truth

Before making non-trivial changes, read `docs/project-overview.md`.

Also inspect the relevant `docs/spec-*.md` before changing documented behavior.

When features, environment, architecture, dependencies, or data models change,
update `docs/project-overview.md` and the relevant specification.

## Product boundary

This repository is Feature B: strict unit-price comparison.

Responsibilities include:
- manually selected product folders
- confirmed weight / quantity / volume data
- strict unit-price calculation
- price trends
- store comparison
- shopping memo functionality

Do NOT turn this repository into a household expense manager.

Do not introduce:
- AI automatic expense categories
- general household expense tracking
- approximate package weights as confirmed data

`price-memo` may optionally reference receipt data from `receipt-manager`,
but it must remain functional without `receipt-manager`.

The dependency direction is B -> A only.
Do not introduce A -> B dependencies.

## Stack

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- Supabase client

Backend:
- Python
- FastAPI
- Supabase
- uv

## Verification

After implementation, run the standard quality check from the repository root as a rule:

    npm run check

If a quality check fails, fix the cause in the code rather than disabling the check or rule.
Run individual checks additionally when needed to investigate a failure.

## Database safety

- shared-supabase-db owns all migrations (`supabase/migrations/`) and applies
  them to Dev/Prod through its protected workflows. price-memo has no
  migration files and must not create, mirror, or apply migrations, or write to
  a hosted database. Shared schema changes are a separate task in
  shared-supabase-db; do not edit other repositories from a price-memo task.
- The price-memo DB contract lives in `db-contracts/price-memo.json`. The
  deploy workflow only runs read-only compatibility checks.
- Check the Dev or Prod database with shared-supabase-db's read-only
  `db-check.yml` workflow. Local SQL validation uses a disposable PostgreSQL
  database, never a shared or hosted one.

## Development

- `npm run dev` starts Vite (`:5173`) and FastAPI (`:8001`) via `scripts/dev.sh`.
  It first checks that the frontend (and the backend, if it sets one) points at
  the development Supabase project and refuses to start otherwise.
- Development env files live outside Git in `~/.config/price-memo/development/`
  and are symlinked into each checkout. Never commit secrets.
- Create extra worktrees with
  `scripts/worktree.sh create <task> --branch <branch>` (under
  `~/worktrees/price-memo/`); prepare an existing one with
  `scripts/worktree.sh setup <path>`; remove one with `git worktree remove`.
  Claude Code desktop session worktrees under `.claude/worktrees/` are managed
  by the app.

## Implementation rules

- Never introduce TypeScript `any`.
- Preserve exact unit semantics and avoid guessed values.
- Follow existing architecture before adding abstractions.
- Prefer small focused changes.
- When changing shared A/B behavior, inspect the integration specification first.

## Commit subjects

- Follow Conventional Commits format: `<type>: <変更内容>`.
- Use lowercase English types and concise Japanese descriptions.
- Do not include custom task or phase identifiers.
- Do not rewrite existing commit history.

## UI verification

When frontend UI changes can affect layout, responsive behavior, styling, or
user interaction, verify the rendered application. Simple non-visual changes do
not require browser verification unless there is a specific reason. After
fixing a visual or interaction bug, verify the affected screen before
considering the task complete.

- Verify against the development server from `npm run dev`
  (`http://localhost:5173`) on desktop and mobile viewports. Do not stop or
  replace a server the session did not start.
- Use the browser tools available in the current Claude Code session.
- Never automate Google OAuth. Do not click app login buttons or otherwise
  drive OAuth re-authentication. Never read, inspect, print, copy into the
  repository, or include profile files, cookies, tokens, `localStorage`, or
  `sessionStorage` in prompts or logs.
- When an authenticated screen cannot be confirmed, stop and report exactly:
  `アプリ側は未認証、Google側のログイン状態は未確認`. Ask the human to sign in
  manually and do not continue until they confirm it.
- Never log out, clear site data, or clear browser storage in a browser profile
  shared with the human. Use a dedicated profile and a separate Dev test account
  for any real logout behavior check.
- If browser operation is unavailable, report UI behavior as UNCONFIRMED with
  the cause; never claim PASS.
