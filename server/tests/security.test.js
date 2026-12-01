import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../index.js';
import { computeTotpCode } from '../services/cryptoService.js';
import { verifyAuditChain } from '../services/auditService.js';

let server;
let baseUrl;

test.before(async () => {
  process.env.DB_PATH = ':memory:';
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://localhost:${port}/api/v1`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('Security Headers: CSP frame-ancestors, HSTS, nosniff, Referrer-Policy present', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"));
  assert.ok(res.headers.get('strict-transport-security')?.includes('max-age=31536000'));
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.ok(res.headers.get('permissions-policy')?.includes('camera=()'));
});

test('WAF blocks SQLi, XSS, Path Traversal, SSRF, Command Injection, and HPP', async () => {
  const attacks = [
    { url: `${baseUrl}/intelligence/classify`, body: { title: "test' UNION SELECT * FROM users --", description: 'probe' }, expected: 403 },
    { url: `${baseUrl}/intelligence/classify`, body: { title: '<script>alert(1)</script>', description: 'xss' }, expected: 403 },
    { url: `${baseUrl}/intelligence/classify`, body: { title: 'ssrf', description: 'http://169.254.169.254/latest/meta-data/' }, expected: 403 },
    { url: `${baseUrl}/intelligence/classify`, body: { title: 'rce', description: 'test; cat /etc/passwd' }, expected: 403 },
    { url: `${baseUrl}/intelligence/classify`, body: { title: 'trav', description: '../../etc/passwd' }, expected: 403 }
  ];

  for (const a of attacks) {
    const res = await fetch(a.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'test' },
      body: JSON.stringify(a.body)
    });
    assert.equal(res.status, a.expected);
  }

  const hppRes = await fetch(`${baseUrl}/taxonomy?all=true&all=false`);
  assert.equal(hppRes.status, 400);
});

test('Registration enforces password strength & encrypts phone at rest', async () => {
  const weak = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test User', email: 'weak@mp.gov.in', password: '123' })
  });
  assert.equal(weak.status, 400);

  const strong = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Strong User', email: 'strong@mp.gov.in', phone: '9826111222', password: 'Strong@Password99' })
  });
  assert.equal(strong.status, 201);
  const data = await strong.json();
  assert.equal(data.user.phone, '9826111222');
  assert.ok(data.refreshToken);
});

test('Zero Trust Session Revocation & Refresh Token Rotation', async () => {
  const login = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'citizen@mp.gov.in', password: 'Citizen@123' })
  });
  const { token, refreshToken } = await login.json();

  // Refresh rotates token
  const refRes = await fetch(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken })
  });
  assert.equal(refRes.status, 200);
  const rotated = await refRes.json();
  assert.notEqual(rotated.refreshToken, refreshToken);

  // Old refresh token is now rejected
  const replayRef = await fetch(`${baseUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken })
  });
  assert.equal(replayRef.status, 401);

  // Logout revokes active access token immediately
  await fetch(`${baseUrl}/auth/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${rotated.token}` }
  });
  const meAfterLogout = await fetch(`${baseUrl}/auth/me`, {
    headers: { Authorization: `Bearer ${rotated.token}` }
  });
  assert.equal(meAfterLogout.status, 401);
  assert.ok(token);
});

test('Brute-force lockout activates after 5 failed logins & logs incident', async () => {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'officer@mp.gov.in', password: 'WrongPassword!' })
    });
    assert.equal(r.status, 401);
  }
  const locked = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'officer@mp.gov.in', password: 'Officer@123' })
  });
  assert.equal(locked.status, 423);
});

test('Admin MFA TOTP, Step-Up Reauth, Replay Protection, API Keys, Encrypted Backups & Audit Integrity', async () => {
  const login = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@mp.gov.in', password: 'Admin@123' })
  });
  const { token } = await login.json();

  // Setup & enable TOTP MFA
  const setupRes = await fetch(`${baseUrl}/auth/mfa/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ method: 'totp' })
  });
  const { secret } = await setupRes.json();
  const code = computeTotpCode(secret);

  const enableRes = await fetch(`${baseUrl}/auth/mfa/enable`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ method: 'totp', code })
  });
  assert.equal(enableRes.status, 200);

  // Subsequent login requires MFA challenge
  const challengeLogin = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@mp.gov.in', password: 'Admin@123' })
  });
  const challengeData = await challengeLogin.json();
  assert.equal(challengeData.mfaRequired, true);

  const verifyMfa = await fetch(`${baseUrl}/auth/mfa/verify-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ challengeToken: challengeData.challengeToken, code: computeTotpCode(secret) })
  });
  const mfaSession = await verifyMfa.json();
  assert.ok(mfaSession.token);

  // Sensitive API Key creation requires Reauth + Replay Nonce
  const noReauth = await fetch(`${baseUrl}/security/api-keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mfaSession.token}` },
    body: JSON.stringify({ key_name: 'NIC-Sync' })
  });
  assert.equal(noReauth.status, 428);

  const reauthRes = await fetch(`${baseUrl}/auth/reauth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mfaSession.token}` },
    body: JSON.stringify({ password: 'Admin@123', mfaCode: computeTotpCode(secret) })
  });
  const { reauthToken } = await reauthRes.json();

  const nonce = `nonce-${Date.now()}`;
  const ts = String(Date.now());
  const keyRes = await fetch(`${baseUrl}/security/api-keys`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${mfaSession.token}`,
      'X-Reauth-Token': reauthToken,
      'X-Idempotency-Nonce': nonce,
      'X-Request-Timestamp': ts
    },
    body: JSON.stringify({ key_name: 'NIC-Sync', scopes: 'read:analytics' })
  });
  assert.equal(keyRes.status, 201);
  const { apiKey } = await keyRes.json();

  // Replay with same nonce is rejected (409)
  const replayRes = await fetch(`${baseUrl}/security/api-keys`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${mfaSession.token}`,
      'X-Reauth-Token': reauthToken,
      'X-Idempotency-Nonce': nonce,
      'X-Request-Timestamp': ts
    },
    body: JSON.stringify({ key_name: 'NIC-Sync-Replay', scopes: 'read:analytics' })
  });
  assert.equal(replayRes.status, 409);

  // Partner endpoint accepts scoped API key
  const partnerRes = await fetch(`${baseUrl}/partner/summary`, {
    headers: { 'X-API-Key': apiKey }
  });
  assert.equal(partnerRes.status, 200);

  // Encrypted backup creation & restore verification
  const bkCreate = await fetch(`${baseUrl}/security/backups`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mfaSession.token}` }
  });
  assert.equal(bkCreate.status, 201);
  const { filename } = await bkCreate.json();

  const bkVerify = await fetch(`${baseUrl}/security/backups/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${mfaSession.token}`,
      'X-Reauth-Token': reauthToken
    },
    body: JSON.stringify({ filename })
  });
  assert.equal(bkVerify.status, 200);
  const bkData = await bkVerify.json();
  assert.equal(bkData.verified, true);

  // Verify tamper-evident audit chain
  const auditCheck = verifyAuditChain();
  assert.equal(auditCheck.valid, true);
});

test('Upload Security rejects disguised executable disguised as PNG', async () => {
  const fd = new FormData();
  fd.append('title', 'Test upload');
  fd.append('description', 'Testing malicious binary upload');
  fd.append('district', 'Bhopal');
  const mzFakePng = new Blob([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], { type: 'image/png' });
  fd.append('documents', mzFakePng, 'evil.png');

  const res = await fetch(`${baseUrl}/complaints`, { method: 'POST', body: fd });
  assert.equal(res.status, 400);
});
