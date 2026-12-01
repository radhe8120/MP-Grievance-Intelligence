# Incident Response Guide — MP Grievance Intelligence AI

## 1. Severity Classification
- **Critical**: Confirmed account takeover, refresh-token reuse, SQL/Command injection attempt, audit-chain integrity failure, or unauthorized PII access.
- **High**: Repeated brute-force login failures (5+), repeated unauthorized admin/privilege probes, or replay attack attempts.
- **Medium**: Unusual API request volume spikes, session device-fingerprint drift, or single blocked WAF payload.

## 2. Containment Procedures (via Admin Security SOC)
1. **Verify Identity**: Sign in to Admin (`Security SOC` tab) and complete **Step-Up Re-Authentication**.
2. **Revoke Compromised Sessions**: In *User Sessions & Revocation*, revoke all active sessions for affected users.
3. **Suspend Compromised Accounts**: In *Emergency Account Suspension*, suspend affected accounts (also revokes all their sessions automatically).
4. **Rotate Keys & Secrets**: Revoke compromised API keys in *Scoped API Keys* and rotate `JWT_SECRET` / `FIELD_ENCRYPTION_KEY` if server compromise is suspected.
5. **Update Incident Record**: Move incident status in *Security Incidents* from `open` -> `investigating` -> `contained` -> `resolved` with containment notes.

## 3. Backup & Recovery Verification
1. Create an encrypted snapshot in *AES-256-GCM Encrypted Backups* (`POST /api/v1/security/backups`).
2. Run *Test Restore* (`POST /api/v1/security/backups/verify`) to confirm decryption and SHA-256 table checksums before promoting a backup.
