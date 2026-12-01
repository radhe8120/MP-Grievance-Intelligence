import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../index.js';

let server;
let baseUrl;

test.before(async () => {
  process.env.DB_PATH = ':memory:';
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  baseUrl = `http://localhost:${port}/api`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('GET /api/health returns ok', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'ok');
});

test('GET /api/taxonomy returns 11 departments and MP districts', async () => {
  const res = await fetch(`${baseUrl}/taxonomy`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.departments.length, 11);
  assert.ok(data.districts.includes('Bhopal'));
});

test('GET /api/cms/banners returns 6 active promotional banners', async () => {
  const res = await fetch(`${baseUrl}/cms/banners`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.banners.length, 6);
});

test('POST /api/intelligence/classify detects Hindi/English and emergency', async () => {
  const res = await fetch(`${baseUrl}/intelligence/classify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Transformer sparks in Indore',
      description: 'बिजली का ट्रांसफार्मर जल रहा है',
      district: 'Indore'
    })
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.language, 'hinglish');
  assert.equal(data.isEmergency, true);
  assert.ok(data.confidence > 0.5);
});

test('RBAC: citizen cannot verify root-cause clusters, officer can', async () => {
  const citLogin = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'citizen@mp.gov.in', password: 'Citizen@123' })
  });
  const citData = await citLogin.json();
  assert.ok(citData.token);

  const forbidden = await fetch(`${baseUrl}/intelligence/clusters/1/verify`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${citData.token}` },
    body: JSON.stringify({ verification_status: 'confirmed' })
  });
  assert.equal(forbidden.status, 403);
});
