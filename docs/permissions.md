# Confidentiality model, threat model and permission test matrix

## Model

- **Deny by default.** A user can read a record only if they own it or hold an explicit grant (user or
  group) of level read (1), edit (2) or manage (3). Enforced in PostgreSQL RLS on every table.
- **Roles are capabilities, not content access.** `admin` manages accounts/groups/roles; `coordinator`
  manages group membership and vocabularies; `researcher/reviewer/contributor/publisher` may create
  records; `publisher` may publish; `importer` sees import logs. None grants reading any record.
- **Proposing and deciding** (D54): `proposer` may submit change proposals and `committee` (like `coordinator`) may decide on
  them, only on content they can read. Accepting applies the value through `app.decide_proposal()`, so a committee member needs
  no edit right. A proposal is visible to its author and the committee only.
- **Affiliation and community membership grant nothing.** Same-organisation colleagues have no implicit access.
- **Links are records.** A link (e.g. evidence ↔ issue) has its own permissions and is visible only if
  the link and both endpoints are readable. Derived content cannot broaden access.
- **Snapshots are never broader than their inputs.** A report snapshot is readable only if the viewer can
  read the snapshot *and every included record* (enforced in its RLS policy).
- **Access labels** (`internal`, `community`, `restricted`) describe intent; grants are what is enforced.
  New records default to *Internal – research team* or *Restricted – only me* (creator's choice).
- **Disclosure** (`attribution_permission`, `derived_publication_permission`) changes require manage
  permission (trigger). Review status (reviewer decision) is a separate field from disclosure and from
  publication state, which only the publication functions can change.
- **Public layer** is a separate schema `pub`, filled only by `app.publish_request()` with an allow-listed
  payload (issue code, title, lead community, definition), after two distinct publisher approvals and with
  derived-publication permission on every source record. Withdrawal hides the release. The public role
  cannot touch `app`. Public pages are disabled unless `PUBLIC_SITE_ENABLED=true`.

## Threat model (summary)

| Threat | Mitigation | Status |
|---|---|---|
| Guessing record IDs / URLs | UUIDs + RLS; detail pages return the same 404 for missing and unauthorised | tested |
| Leak via counts, joins, filters, search | all counts/search/joins run under RLS | tested |
| Leak via exports / reports / snapshots | builders reuse RLS queries; snapshot policy checks included records | tested |
| Leak via audit log, revisions, permission rows | RLS on `audit_events`, `revisions`, `record_permissions` | tested |
| Attachment names | `documents` under RLS (uploads not yet enabled) | tested (table) |
| Privileged admin reading content | no role-based content access; admin self-grant blocked | tested |
| Admin adds self to a team group | possible and audited (`group.member_add`) | residual — require two-person control in Phase B |
| Application bug bypassing checks | DB-level RLS with non-owner role, `NOBYPASSRLS` | by design |
| SQL injection | parameterised queries; identifiers from allow-lists only | by design |
| XSS | React escaping; Markdown sanitised (`sanitize-html`); http(s)-only links; CSP | unit-tested |
| CSRF | Next.js server-action origin check; `SameSite=Strict` session cookie | by design |
| Session theft | random 256-bit token, only SHA-256 stored, httpOnly, `Secure` behind HTTPS, TTL | by design |
| Credential stuffing | scrypt hashes; login throttle (in-memory, single instance) | partial |
| Spreadsheet formula injection | prefix `'` on = + - @ TAB CR; codes as text | unit-tested |
| Shared cache of private pages | `Cache-Control: private, no-store` | e2e-tested |
| Clickjacking | `X-Frame-Options: DENY`, `frame-ancestors 'none'` | e2e-tested |
| Sensitive data in error messages | generic action errors; production React errors redacted | by design |
| Public snapshot drifting with private edits | copied payload, not a view | tested |
| Stale public copy after withdrawal | RLS on `pub` hides withdrawn releases | tested |
| SSRF via URL ingestion | no server-side fetching of URLs at all | by design |
| Malicious uploads | uploads not implemented in Phase A | open (Phase B) |
| MFA | not implemented | open (before external access) |

## Minimum permission test matrix (implemented)

`tests/integration/permissions.test.ts` (database) and `tests/e2e/app.spec.ts` (browser).
Fixtures are synthetic: F1 restricted evidence owned by contributor A (+ restricted document),
F2 restricted evidence owned by a researcher linked to #03 via a restricted link, F3 team evidence.

| Identity \ target | F1 | F2 (+link) | F3 | Seed issues | Credentials | `pub` write |
|---|---|---|---|---|---|---|
| anonymous | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| contributor A (owner of F1) | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| contributor B (unrelated) | ✗ (✓ only while in granted group) | ✗ | ✗ | ✗ | ✗ | ✗ |
| colleague of A (same organisation) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
| coordinator | ✗ | ✗ | ✓ | ✓ | ✗ | ✗ |
| reviewer | ✗ | ✗ (✓ after explicit grant; link needs its own grant; revocation immediate) | ✓ | ✓ | ✗ | ✗ |
| publisher | ✗ | ✗ | ✓ | ✓ | ✗ | via function only |
| technical admin | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

Also covered: direct ID, joins (issue detail), counts (issue list, dashboard), search, exports,
report generation, snapshots, revisions/audit/permission rows, attachments, write denial, admin
self-grant, disabled accounts, disclosure changes, publication (approvals, permission, isolation,
withdrawal), public role isolation, cache headers, anonymous redirects.
