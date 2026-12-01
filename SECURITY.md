# Security Architecture & Policy — MP Grievance Intelligence AI (V2)

No software system is 100% immune to compromise. This project implements layered **defense-in-depth** controls aligned with **OWASP ASVS** and **OWASP Top 10 (2021)** while transparently documenting residual risks and production prerequisites.

## Implemented Security Controls

| Module | Control | Implementation |
|---|---|---|
| **Zero Trust & RBAC** | Server-side session verification, RBAC, step-up re-auth | `server/middleware/auth.js` (`authenticate`, `requireRole`, `requireReauth`) |
| **Authentication & MFA** | Short-lived HS256 JWT (15m), Rotating Refresh Tokens (7d), TOTP MFA (RFC 6238), Email OTP challenges, bcrypt (cost 12), password policy, 5-attempt lockout | `server/routes/auth.js`, `server/services/cryptoService.js` |
| **Web Application Firewall** | SQLi, XSS, Path Traversal, Command Injection, SSRF, HPP inspection, CSRF origin/header verification, Replay protection (`X-Idempotency-Nonce`) | `server/middleware/securityWaf.js` |
| **API Security** | Versioned `/api/v1` routes, rate limiting, strict CORS allowlist, 1MB body limit, scoped rotatable `X-API-Key` | `server/index.js`, `server/routes/security.js` |
| **Database & Crypto** | Parameterized SQL (`node:sqlite`), AES-256-GCM field encryption (`users.phone`, `complaints.location_area`, `mfa_secret_enc`), encrypted backups + restore verification | `server/services/cryptoService.js`, `server/services/backupService.js` |
| **Threat Detection & SOC** | Real-time `security_events` and automated `security_incidents` escalation, Admin Security Operations Center UI | `server/services/threatDetector.js`, `client/src/components/SecurityDashboard.jsx` |
| **File Upload Isolation** | Citizen documents stored in `server/private_uploads/` outside static `/uploads`, magic-byte + executable signature scan, SHA-256 integrity, RBAC-protected download | `server/services/fileSecurityService.js`, `server/routes/complaints.js` |
| **HTTP Security Headers** | CSP (`frame-ancestors 'none'`), HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` | `server/middleware/securityWaf.js` |
| **Tamper-Evident Audit Log** | SHA-256 hash-chained `audit_logs` (`prev_hash` -> `entry_hash`), secret redaction, chain verification | `server/services/auditService.js` |

## Reporting a Vulnerability
Do not open public GitHub issues for sensitive security flaws. Contact the platform security lead privately with reproduction details and impact scope.
