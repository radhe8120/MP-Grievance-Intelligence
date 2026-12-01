# Security Configuration & Deployment Checklist

## 1. Required Production Environment Variables
Copy `.env.example` to `.env` (never commit `.env` to Git):
- `NODE_ENV=production` (disables dev OTP previews, hides internal stack/error details, enforces required secrets on startup).
- `JWT_SECRET`: Generate a 48+ byte CSPRNG hex key.
- `FIELD_ENCRYPTION_KEY`: Generate a 32+ byte CSPRNG hex key for AES-256-GCM PII & backup encryption.
- `ALLOWED_ORIGINS`: Strict comma-separated HTTPS origin allowlist (e.g., `https://grievance.mp.gov.in`).

## 2. Infrastructure & Transport Hardening
- **TLS / HTTPS**: Terminate TLS 1.3 at Nginx / Cloudflare / Load Balancer and redirect all HTTP traffic to HTTPS.
- **DDoS & Edge WAF**: Place the origin server behind Cloudflare / AWS WAF / CDN rate limiting.
- **Database**:
  - Restrict filesystem permissions on `server/db/grievance.sqlite` (`chmod 600` on Linux).
  - For full at-rest database encryption and TLS connections in multi-node production, migrate from local SQLite to encrypted PostgreSQL (TLS `sslmode=require` + KMS disk encryption) or SQLCipher.
- **Docker / Process Isolation**: Run Node.js as a non-root user with read-only root filesystem where possible and mounted persistent volumes for `server/db`, `server/private_uploads`, and `server/backups`.

## 3. Dependency Scanning Workflow
Run before every release or in CI:
```powershell
cd server; npm run security:audit
cd client; npm run security:audit
cd server; npm test
```
