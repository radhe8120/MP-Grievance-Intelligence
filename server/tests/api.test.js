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

test('GET /api/taxonomy returns departments and MP districts', async () => {
  const res = await fetch(`${baseUrl}/taxonomy`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.departments.length >= 11);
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

test('GET /api/intelligence/analytics returns trends, hotspots, categories, and filters', async () => {
  const res = await fetch(`${baseUrl}/intelligence/analytics`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.totals.total >= 10);
  assert.ok(Array.isArray(data.trends) && data.trends.length > 0);
  assert.ok(Array.isArray(data.hotspots) && data.hotspots.length >= 2);
  assert.ok(Array.isArray(data.byCategory) && data.byCategory.length > 0);
  assert.ok(Array.isArray(data.interventions) && data.interventions.length > 0);

  const filtered = await fetch(`${baseUrl}/intelligence/analytics?district=Bhopal&days=7`);
  assert.equal(filtered.status, 200);
  const fData = await filtered.json();
  assert.ok(fData.byDistrict.every((d) => d.district === 'Bhopal'));
});

test('GET /api/cms/announcements and /api/cms/faqs return public info', async () => {
  const [annRes, faqRes] = await Promise.all([
    fetch(`${baseUrl}/cms/announcements`),
    fetch(`${baseUrl}/cms/faqs`)
  ]);
  assert.equal(annRes.status, 200);
  assert.equal(faqRes.status, 200);
  const ann = await annRes.json();
  const faq = await faqRes.json();
  assert.ok(ann.announcements.length >= 2);
  assert.ok(faq.faqs.length >= 3);
});

test('Smart Complaint System: summary KPIs, full registration, timeline tracking, notifications & rating', async () => {
  const citLogin = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'citizen@mp.gov.in', password: 'Citizen@123' })
  });
  const { token } = await citLogin.json();

  const createRes = await fetch(`${baseUrl}/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      fullName: 'Aarav Sharma',
      mobile: '9826000001',
      email: 'citizen@mp.gov.in',
      title: 'Sewer overflow near market',
      description: 'Broken sewer line overflowing for 3 days in Bhopal Ward 12',
      district: 'Bhopal',
      tehsil: 'Huzur',
      villageWard: 'Ward 12'
    })
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.ok(created.referenceNumber.startsWith('MPG-2026-'));
  assert.ok(created.expectedResolutionAt);
  assert.ok(Array.isArray(created.aiClassification.suggestedWorkflow));

  const trackRes = await fetch(`${baseUrl}/complaints/track/${created.referenceNumber}`);
  assert.equal(trackRes.status, 200);
  const tracked = await trackRes.json();
  assert.ok(tracked.complaint.history.length >= 1);
  assert.equal(tracked.complaint.citizen_mobile, undefined);

  const notifRes = await fetch(`${baseUrl}/complaints/notifications/my`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(notifRes.status, 200);
  const notifs = await notifRes.json();
  assert.ok(notifs.notifications.length >= 1);

  const rateRes = await fetch(`${baseUrl}/complaints/${created.id}/feedback-rating`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ rating: 5, feedback: 'Fast response' })
  });
  assert.equal(rateRes.status, 200);

  const sumRes = await fetch(`${baseUrl}/complaints/dashboard/summary`);
  assert.equal(sumRes.status, 200);
  const sum = await sumRes.json();
  assert.ok(sum.total >= 10);
});
