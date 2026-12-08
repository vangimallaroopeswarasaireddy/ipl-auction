# Security Maintenance & Patch Management Guide (Section 19)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Baseline Security Controls Reference:** [`docs/SECURITY.md`](SECURITY.md)

---

## 1. Continuous Security Hygiene Schedule

| Area | Action | Frequency / Trigger | Command / Procedure |
| :--- | :--- | :--- | :--- |
| **Dependency Vulnerabilities** | Audit production & dev packages across root Web, `server/`, and `mobile/` | Monthly & on Dependabot alert | `npm audit --omit=dev`, `npm audit --prefix server`, `npm audit --prefix mobile` |
| **Tracked Known Advisories (`docs/KNOWN_ISSUES.md`)** | Plan major upgrades carefully without breaking builds | Next scheduled maintenance sprint | Upgrade `server/` `zod` `v3 -> v4` cleanly; upgrade `mobile/` Expo SDK `52 -> 57` when EAS toolchain is updated |
| **Secret & JWT Rotation** | Rotate `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (`>= 32` random bytes each) | Every `90–180` days or immediately on suspected exposure | Generate via `openssl rand -hex 32`; update server host secrets & restart (`server/src/config.js` enforces non-default secrets in `prod`) |
| **TLS / Reverse Proxy Headers** | Verify auto-renewing Let's Encrypt certs & security headers (`HSTS`, `nosniff`, `DENY`) | Monthly check | `curl -I https://api.iplauctionlive.com/health` |
| **RBAC & Admin Review** | Audit accounts holding `admin`/`moderator` rows in PostgreSQL `user_roles` | Quarterly | Inspect `SELECT u.id, u.email, r.role_id FROM user_roles r JOIN users u ON u.id = r.user_id;` |
| **Security Audit Log Review** | Monitor `audit_logs` for anomalies (`auth.forgot_password` bursts, unexpected `admin.*` mutations) | Weekly once live | Inspect recent `audit_logs` rows ordered by `created_at DESC` |

---

## 2. Emergency Vulnerability & Leak Response Protocol
1. **Contain:** Revoke compromised credentials (`UPDATE refresh_tokens SET revoked_at = NOW();` if JWT signing keys leaked), enable strict rate limiting, or temporarily block abusive IPs at proxy/edge level.
2. **Rotate Secrets:** Issue new `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, database password (`DATABASE_URL`), and `ADMIN_PASSWORD` in cloud env vars.
3. **Patch & Verify:** Apply fix + security test inside `server/tests/integrationSuite.test.js`, confirm `npm test --prefix server` passes, deploy patch, and document summary in [`CHANGELOG.md`](../CHANGELOG.md).
4. **Prevent Recurrence:** Confirm `git ls-files` and `.gitignore` never expose `.env*`, keystores (`*.jks`, `*.keystore`, `*.pem`), or `server/backups/` snapshots.
