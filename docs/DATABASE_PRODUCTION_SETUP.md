# PostgreSQL Production Setup Guide (Section 17)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Provisioning & Network Isolation

- **Private Network Only:** Never bind PostgreSQL port `5432` to `0.0.0.0` on public internet interfaces. In [`docker-compose.yml`](../docker-compose.yml), `postgres:16-alpine` runs solely on internal bridge network `ipl_internal` without a published `ports:` directive.
- **Managed Cloud Access:** When using Neon, Render PG, AWS RDS, or DigitalOcean Managed PostgreSQL:
  - Enforce TLS (`DATABASE_SSL=true` in `server/.env`). Set `DATABASE_SSL_REJECT_UNAUTHORIZED=true` when using standard trusted CA certificates.
  - Restrict inbound rules (`IP Allowlist` / VPC Peering) exclusively to your backend server's egress IPs.

---

## 2. Credentials, Pooling & Schema Migrations

- Use least-privilege dedicated DB user (`ipl_admin`, never `postgres` superuser in application runtime if optional app role exists) with 32+ char password.
- Set `DB_POOL_MAX=20` cleanly in `server/.env` (tune down to `10` on small free-tier Postgres limits).
- Apply SQL migrations idempotently in order via `npm run server:migrate` (`001_initial_schema.sql`, `002_seed_roles_settings.sql`, `003_password_reset_tokens.sql`), then seed initial catalog & RBAC admin (`npm run server:seed`).

---

## 3. Backups & Monitoring

- Configure daily `npm run server:backup` (covers all 23 tables in [`BACKUP_TABLE_ORDER`](../server/scripts/backup.js) with SHA-256 checksums) plus provider PITR/snapshots, synced off-host to encrypted R2/B2/S3.
- Periodically verify restores against scratch DB via `node server/scripts/restore.js <backup-file.json.gz>`.
