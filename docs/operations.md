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

## Backup and restore (verified)

```bash
npm run db:backup -- /secure/backup/dir
```

Writes `eumr-<UTC timestamp>.dump` (pg_dump custom format, includes schema, data, RLS policies, grants,
audit and revisions) plus a `.sha256` file, permissions 600. Store encrypted and access-controlled.

Restore into a fresh database (roles recreated, empty DB; do **not** run migrations first):

```bash
npm run db:setup -- --drop
```

```bash
bash scripts/restore.sh /secure/backup/dir/eumr-YYYYmmddTHHMMSSZ.dump
```

Verification performed on 2026-11-27: restore into a scratch database → anonymous app role sees 0
issues, researcher sees 22 (RLS intact), `npm run db:migrate` reports up to date, import dry-run reports
0 differences. (This check revealed that CHECK constraints querying the vocabulary table broke
`pg_restore`; migration 005 replaced them with validation triggers.)

Full structured export (vendor independence): the dump above, or CSV/XLSX exports per view.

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
