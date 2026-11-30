# Operations

## Environments

| Env | Database | Data | Public pages |
|---|---|---|---|
| dev (local) | `eumr` | shareable workbook + synthetic demo users | off |
| test (automated) | `eumr_test`, rebuilt every run | workbook + synthetic fixtures | off (on only inside tests of `pub`) |
| staging / prod | separate instances, not created | real data only in prod | off until approval |

No secrets in the repository: `.env` is git-ignored; `.env.example` and `deploy/env.production.example`
contain placeholders only. The web process needs only `DATABASE_URL` (and `DATABASE_PUBLIC_URL` if public
pages are ever enabled); `DATABASE_OWNER_URL` belongs to the release/migration job.

## Backup and restore (verified; Windows, macOS, Linux)

```bash
npm run db:backup
```

Writes to `backups/` (or `npx tsx scripts/backup.ts --out <folder>`): `eumr-<UTC timestamp>.dump` (pg_dump custom
format: schema, data, RLS policies, grants, audit and revisions), a `.sha256` checksum and a readable Excel copy of the
register (`-register.xlsx`, v04 format; `--no-excel` to skip). `pg_dump`/`pg_restore` are found on PATH, in
`C:\Program Files\PostgreSQL\<version>\bin` (newest first) or in `PG_BIN`. The password is passed through the
environment, never on the command line. Store backups encrypted and access-controlled, never in git or e-mail.

Restore (replaces the whole database; checksum verified first; requires `DATABASE_ADMIN_URL`):

```bash
npx tsx scripts/restore.ts backups/eumr-YYYYmmddTHHMMSSZ.dump --confirm
```

```bash
npm run db:migrate
```

(the second command upgrades an older backup to the current schema). Verification on 2026-11-30: backup of the
development database, restore into a scratch database → 135 questions, 66 observations, active taxonomy v03; the
anonymous application role sees 0 issues (RLS intact); migrations up to date.

Full structured export (vendor independence): the dump above; the **full register workbook** (Reports → *Download
the register*, or `npm run export:register`) in the v04 sheet/column format, which the importer reads back with no
difference; or CSV/XLSX exports per view.

## The platform is the source of record (since 2026-11-30)

Content is edited in the platform (issues, active questions, monthly reviews, sources…). Every edit is versioned
(Changes page, record history). Excel is an output: download the register whenever a workbook is needed. Re-importing
a workbook never overwrites a platform edit (`local_edit_preserved`); re-importing an export changes nothing; records
created in the platform are recognised by their natural key (code, name, period + question) and not duplicated.

## Revocation

- Remove a person's access to a record: *Record controls → Sharing & disclosure → revoke* (immediate).
- Remove group membership: *Admin → Groups* (immediate for all records shared with the group).
- Disable an account: *Admin → Users → disable* (all access stops at the next request; sessions are
  rejected for non-active users).
- Withdraw a public release: *Publishing → Withdraw* (public rows hidden immediately; copies already
  downloaded by readers cannot be recalled).

## Logging

Audit events (`app.audit_events`) record actor, action, record id and changed field **names** only — never
bodies or secrets. Server errors are logged without SQL parameters. No analytics or telemetry.

## Launch checklist (before any external access — not done)

- [ ] Sponsor approval: owner, name/branding, editorial and publication authority, hosting region (EU), cost ceiling
- [ ] Legal: IP and reuse licence, contributor terms, data-processing roles, privacy notice, retention/deletion policy, competition-law review of information exchange
- [ ] MFA for all accounts; per-instance shared rate limiting; password reset flow
- [ ] File uploads with allow-list, size limits, malware scanning and quarantine, private storage with short-lived URLs
- [ ] Independent security review and penetration test of the permission model
- [ ] Two-person control for admin group-membership changes
- [ ] Incident response and operational ownership; backup schedule and restore drill
- [ ] Staging environment with synthetic data; production secrets in a secret manager; HTTPS + `COOKIE_SECURE=true`
- [ ] `PUBLIC_SITE_ENABLED` stays `false` until a publication charter is approved
