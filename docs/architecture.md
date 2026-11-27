# Architecture

## Overview

One deployable Next.js 15 (App Router, TypeScript, server components + server actions) application
and one PostgreSQL 16 database. No client-side data store, no external services, no AI.

```
Browser ──HTTPS──► Next.js server ──(eumr_app, RLS, app.user_id per transaction)──► schema app
                        │
                        └──(eumr_public, SELECT only, only if PUBLIC_SITE_ENABLED)──► schema pub
CLI (migrate, import, demo users, backup) ──(eumr_owner)──► app + pub
```

### Three database roles

| Role | Used by | Rights |
|---|---|---|
| `eumr_owner` | migrations, importer, backup | owns all objects; bypasses RLS as owner |
| `eumr_app` | every web request | DML on content tables under **RLS (NOBYPASSRLS)**; no access to credentials, sessions, invitations, `pub` |
| `eumr_public` | public pages (disabled by default) | `SELECT` on `pub.releases`/`pub.release_items` only (published rows) |

### Request flow

1. Middleware: no session cookie → `/login`; adds `Cache-Control: private, no-store`; `/public/*` → 404 unless enabled.
2. `getCurrentUser()` hashes the cookie token and calls `app.session_user_id()` (security definer).
3. `withUser(userId, fn)` opens a transaction, `set_config('app.user_id', …, true)`, runs all queries.
4. Every table policy calls `app.access_level(id)` → 0 none / 1 read / 2 edit / 3 manage, computed from
   ownership and explicit grants (user or group) only. Link tables additionally require read access to
   both endpoints. Counts, joins, search and exports inherit this automatically.
5. Mutations are server actions (Next.js origin check = CSRF protection; `SameSite=Strict` cookie),
   validated against field allow-lists (`src/lib/entities.ts`, `src/lib/links.ts`) and controlled
   vocabularies; the database enforces permission and vocabulary again.

## Record envelope pattern

Every content row **and every link row** has `id` referencing `app.records`, which holds owner,
access label, review status, publication state, attribution / derived-publication permission,
personal-data flag, provenance (sheet, row, raw values, import hash) and timestamps. Permissions live in
`app.record_permissions`. This gives uniform RLS, audit, revision history and import provenance.

```mermaid
erDiagram
  records ||--o{ record_permissions : "grants"
  records ||--|| issues : "envelope"
  communities ||--o{ issues : "lead"
  issues ||--o{ sub_issues : "parent"
  issues ||--o{ issue_links : "from/to"
  issues ||--o{ issue_sources : ""
  sources ||--o{ issue_sources : ""
  sub_issues ||--o{ sub_issue_sources : ""
  solutions ||--o{ solution_issue_links : "coverage"
  issues ||--o{ solution_issue_links : ""
  solutions ||--o{ solution_sources : ""
  solutions ||--o{ solution_organisations : ""
  organisations ||--o{ solution_organisations : ""
  organisations ||--o{ organisation_issues : ""
  issues ||--o{ stakeholder_assignments : "5 roles"
  stakeholder_assignments ||--o{ stakeholder_assignment_organisations : "exact match"
  evidence_items ||--o{ evidence_links : "supports/contradicts"
  evidence_items ||--o{ evidence_sources : "locator"
  pilots ||--o{ pilot_solutions : ""
  pilots ||--o{ pilot_issues : ""
  pilots ||--o{ regulatory_decisions : ""
  regulatory_precedents ||--o{ precedent_issue_links : ""
  regulatory_requirements ||--o{ requirement_issue_links : "crosswalk"
  issues ||--o{ assessments : "history"
  issues ||--o{ challenges : ""
  issues ||--o{ investigation_actions : ""
  publication_requests ||--o{ publication_approvals : "2 publishers"
  publication_requests ||--o| pub_releases : "sanitised copy"
```

Full column list: `docs/data-dictionary.md`.

## Module layout

| Path | Responsibility |
|---|---|
| `db/migrations/` | SQL migrations (schema, RLS, vocabularies, publication functions) |
| `src/importer/` | `read.ts` namespace-aware XLSX reader; `plan.ts` validation/mapping; `apply.ts` transactional upsert |
| `src/lib/db.ts` | pools, `withUser()` |
| `src/lib/auth.ts`, `passwords.ts` | sessions, scrypt hashing, login throttle |
| `src/lib/queries.ts` | all read queries (RLS-scoped) |
| `src/lib/entities.ts`, `links.ts`, `records.ts` | write allow-lists and helpers |
| `src/lib/reports.ts`, `components/report.tsx` | deterministic reports |
| `src/lib/csv.ts` | CSV/XLSX export with formula-injection protection |
| `src/server/actions.ts` | all server actions (mutations) |
| `src/app/**` | pages and route handlers (`/export/[view]`) |
| `tests/` | unit, integration (DB + RLS), e2e (Playwright) |

## Search

PostgreSQL full-text search (`tsvector` generated columns, GIN indexes) per entity, executed under RLS;
exact ID match also supported. Semantic/AI search is out of scope for Phase A.

## Performance notes

Targets (hundreds of organisations, thousands of records) are met by server-side filtering and indexes.
`app.access_level()` is evaluated per row; at larger scales, materialise effective permissions or move
lists to keyset pagination (lists are currently unpaginated — see limitations).
