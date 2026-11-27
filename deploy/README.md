# Deployment configuration example — NOT DEPLOYED

Nothing in this repository has been deployed. External deployment, hosting region, paid
infrastructure and public release require explicit sponsor approval (brief §2, §12, §15).

Example target (EU region proposed):

- One Node.js 22 container running `npm ci && npm run build && npm start` behind an HTTPS reverse
  proxy (TLS termination, HSTS, request-size limits, rate limiting at the edge).
- Managed PostgreSQL 16 with encryption at rest, private networking, automated backups and PITR.
  Run `npm run db:setup` once with an administrative connection, then `npm run db:migrate` on
  every release (owner role). The web container receives ONLY `DATABASE_URL` (eumr_app) and,
  if and when public pages are approved, `DATABASE_PUBLIC_URL` (eumr_public).
- Secrets from the platform secret store. `COOKIE_SECURE=true`. `PUBLIC_SITE_ENABLED=false`
  until sponsor approval and the launch checklist in docs/operations.md is complete.
- Separate dev / staging / prod databases; no real confidential data outside prod.

See `deploy/env.production.example` for the variable list.
