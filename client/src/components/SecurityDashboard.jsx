import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import {
  ShieldCheck, ShieldAlert, KeyRound, Lock, RefreshCw, Database, UserX,
  Activity, CheckCircle2, AlertTriangle, Terminal, Copy
} from 'lucide-react';

export default function SecurityDashboard({ user, onUserRefresh }) {
  const [overview, setOverview] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [users, setUsers] = useState([]);
  const [apiKeys, setApiKeys] = useState([]);
  const [backups, setBackups] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // MFA Setup State
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState('');

  // Re-authentication Token & Prompt
  const [reauthToken, setReauthToken] = useState('');
  const [reauthPass, setReauthPass] = useState('');
  const [reauthOtp, setReauthOtp] = useState('');

  // API Key creation
  const [newKeyName, setNewKeyName] = useState('');
  const [createdKeySecret, setCreatedKeySecret] = useState('');

  const loadAll = async () => {
    setErr('');
    try {
      const [ov, ses, inc, usr, keys, bks] = await Promise.all([
        apiFetch('/security/overview'),
        apiFetch('/security/sessions'),
        apiFetch('/security/incidents'),
        apiFetch('/security/users'),
        apiFetch('/security/api-keys'),
        apiFetch('/security/backups')
      ]);
      setOverview(ov);
      setSessions(ses.sessions || []);
      setIncidents(inc.incidents || []);
      setUsers(usr.users || []);
      setApiKeys(keys.apiKeys || []);
      setBackups(bks.backups || []);
    } catch (e) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const performReauth = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await apiFetch('/auth/reauth', {
        method: 'POST',
        body: JSON.stringify({ password: reauthPass, mfaCode: reauthOtp })
      });
      setReauthToken(res.reauthToken);
      setReauthPass('');
      setReauthOtp('');
      setMsg('Step-up re-authentication verified (valid for 5 minutes).');
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const runScan = async () => {
    setErr('');
    const res = await apiFetch('/security/scan', { method: 'POST' });
    setMsg(`Live security scan completed: ${res.overallStatus.toUpperCase()}`);
    loadAll();
  };

  const revokeSession = async (sessionId) => {
    await apiFetch(`/security/sessions/${sessionId}/revoke`, { method: 'POST' });
    setMsg(`Revoked session ${sessionId.slice(0, 8)}...`);
    loadAll();
  };

  const updateIncident = async (id, status) => {
    await apiFetch(`/security/incidents/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    setMsg(`Incident #${id} updated to ${status}`);
    loadAll();
  };

  const toggleSuspend = async (u) => {
    setErr('');
    try {
      await apiFetch(`/security/users/${u.id}/suspend`, {
        method: 'POST',
        reauthToken,
        withReplayProtection: true,
        body: JSON.stringify({ suspend: !u.is_suspended })
      });
      setMsg(`${u.is_suspended ? 'Restored' : 'Suspended'} account ${u.email}`);
      loadAll();
    } catch (e) {
      setErr(e.message);
    }
  };

  const createApiKey = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await apiFetch('/security/api-keys', {
        method: 'POST',
        reauthToken,
        withReplayProtection: true,
        body: JSON.stringify({ key_name: newKeyName, scopes: 'read:analytics' })
      });
      setCreatedKeySecret(res.apiKey);
      setNewKeyName('');
      setMsg('New scoped API Key issued (copy now — shown once).');
      loadAll();
    } catch (e2) {
      setErr(e2.message);
    }
  };

  const revokeApiKey = async (id) => {
    setErr('');
    try {
      await apiFetch(`/security/api-keys/${id}/revoke`, { method: 'POST', reauthToken });
      setMsg(`Revoked API Key #${id}`);
      loadAll();
    } catch (e) {
      setErr(e.message);
    }
  };

  const createBackup = async () => {
    const res = await apiFetch('/security/backups', { method: 'POST' });
    setMsg(`Encrypted backup created: ${res.filename} (${res.sizeBytes} bytes)`);
    loadAll();
  };

  const verifyBackup = async (filename) => {
    setErr('');
    try {
      const res = await apiFetch('/security/backups/verify', {
        method: 'POST',
        reauthToken,
        body: JSON.stringify({ filename })
      });
      setMsg(`Backup ${filename} decrypted & verified (${Object.keys(res.tableCounts).length} tables intact).`);
    } catch (e) {
      setErr(e.message);
    }
  };

  const startTotpSetup = async () => {
    const res = await apiFetch('/auth/mfa/setup', { method: 'POST', body: JSON.stringify({ method: 'totp' }) });
    setMfaSetup(res);
  };

  const enableMfa = async () => {
    setErr('');
    try {
      await apiFetch('/auth/mfa/enable', { method: 'POST', body: JSON.stringify({ method: 'totp', code: mfaCode }) });
      setMfaSetup(null);
      setMfaCode('');
      setMsg('Admin TOTP Multi-Factor Authentication is now active!');
      if (onUserRefresh) onUserRefresh();
      loadAll();
    } catch (e) {
      setErr(e.message);
    }
  };

  if (!overview) return <div className="p-8 text-center text-slate-500">Loading Security Operations Center...</div>;

  return (
    <div className="space-y-6">
      {msg && <div className="p-3.5 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm font-medium">{msg}</div>}
      {err && <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm font-medium">{err}</div>}

      {/* Top SOC Header + Posture */}
      <div className="bg-purple-950 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 shadow">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-green-400" />
            <h2 className="text-xl font-bold">Enterprise Security Operations Center (SOC)</h2>
          </div>
          <p className="text-xs text-purple-200">
            Live backend security telemetry • Audit Chain: <strong>{overview.auditIntegrity?.valid ? 'VERIFIED' : 'ALERT'}</strong> ({overview.auditIntegrity?.checkedCount} entries) • Admin MFA Coverage: <strong>{overview.metrics?.adminMfaCoverage}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={runScan}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-xs font-bold"
        >
          <RefreshCw className="w-4 h-4" /> Run Live Security Audit Scan
        </button>
      </div>

      {/* Real Backend Security KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Overall Status</div>
          <div className={`text-lg font-bold mt-1 ${overview.status === 'protected' ? 'text-green-700' : 'text-amber-600'}`}>
            {overview.status === 'protected' ? 'Protected' : 'Attention Required'}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Active Sessions</div>
          <div className="text-2xl font-bold text-purple-900 mt-1">{overview.metrics?.activeSessions}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-orange-100 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Failed Logins (24h)</div>
          <div className="text-2xl font-bold text-orange-600 mt-1">{overview.metrics?.failedLogins24h}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-red-100 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">WAF Blocked (24h)</div>
          <div className="text-2xl font-bold text-red-600 mt-1">{overview.metrics?.blockedAttacks24h}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-red-100 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase">Open Incidents</div>
          <div className="text-2xl font-bold text-red-700 mt-1">{overview.metrics?.openIncidents}</div>
        </div>
      </div>

      {/* Admin MFA + Step-Up Re-Authentication Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950 flex items-center gap-2">
            <Lock className="w-4 h-4 text-purple-700" /> Step-Up Re-Authentication (Zero Trust)
          </h3>
          <p className="text-xs text-slate-600">
            Required for sensitive actions (API key issuance/revocation, account suspension, backup restore verification).
          </p>
          <form onSubmit={performReauth} className="flex flex-wrap gap-2">
            <input
              type="password"
              required
              value={reauthPass}
              onChange={(e) => setReauthPass(e.target.value)}
              placeholder="Confirm Admin Password"
              className="flex-1 min-w-[160px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            {user?.mfa_enabled && (
              <input
                type="text"
                value={reauthOtp}
                onChange={(e) => setReauthOtp(e.target.value)}
                placeholder="6-digit TOTP"
                className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            )}
            <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-purple-700 text-white text-xs font-semibold hover:bg-purple-800">
              {reauthToken ? 'Re-Auth Verified ✓' : 'Verify Re-Auth'}
            </button>
          </form>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-green-700" /> Admin Multi-Factor Authentication (TOTP)
          </h3>
          {user?.mfa_enabled ? (
            <div className="flex items-center gap-2 text-xs text-green-800 bg-green-50 p-3 rounded-xl border border-green-200">
              <CheckCircle2 className="w-4 h-4" /> MFA is active on your account ({user.mfa_method}).
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" /> Enable TOTP Authenticator MFA to harden admin login.
              </div>
              {!mfaSetup ? (
                <button type="button" onClick={startTotpSetup} className="px-3.5 py-1.5 rounded-lg bg-green-700 text-white text-xs font-semibold">
                  Setup TOTP Authenticator
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <div><strong>Secret:</strong> <code className="font-mono bg-white px-1.5 py-0.5 rounded border">{mfaSetup.secret}</code></div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="Enter 6-digit code"
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                    />
                    <button type="button" onClick={enableMfa} className="px-3 py-1 rounded-lg bg-purple-700 text-white font-semibold">
                      Confirm &amp; Enable
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Latest Security Scan Results */}
      {overview.lastScan && (
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-purple-950">Last Automated Security Configuration Scan</h3>
            <span className="text-xs text-slate-500">{overview.lastScan.created_at}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {overview.lastScan.findings.map((f, i) => (
              <div key={i} className="p-3 rounded-xl border border-slate-200 flex items-start justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{f.control}</div>
                  <div className="text-slate-600 mt-0.5">{f.detail}</div>
                </div>
                <span className={`px-2 py-0.5 rounded-full font-bold uppercase ${f.status === 'pass' ? 'bg-green-100 text-green-800' : f.status === 'warn' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>
                  {f.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incidents & Security Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-600" /> Security Incidents ({incidents.length})
          </h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {incidents.length === 0 ? (
              <p className="text-xs text-slate-500">No security incidents recorded.</p>
            ) : (
              incidents.map((inc) => (
                <div key={inc.id} className="p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-purple-800">{inc.incident_code}</span>
                    <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold uppercase">{inc.severity}</span>
                  </div>
                  <div className="font-semibold text-slate-900">{inc.title}</div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">Status: <strong>{inc.status}</strong></span>
                    <select
                      value={inc.status}
                      onChange={(e) => updateIncident(inc.id, e.target.value)}
                      className="rounded border border-slate-300 px-2 py-0.5 text-xs"
                    >
                      <option value="open">Open</option>
                      <option value="investigating">Investigating</option>
                      <option value="contained">Contained</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950 flex items-center gap-2">
            <Terminal className="w-4 h-4 text-orange-600" /> Real-Time Threat &amp; WAF Event Stream
          </h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {(overview.recentEvents || []).length === 0 ? (
              <p className="text-xs text-slate-500">No threat events detected yet.</p>
            ) : (
              overview.recentEvents.map((ev) => (
                <div key={ev.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{ev.event_type} {ev.blocked ? '(BLOCKED)' : ''}</div>
                    <div className="text-slate-500">{ev.method} {ev.endpoint} • {ev.ip_address}</div>
                  </div>
                  <span className="text-[10px] font-bold uppercase text-orange-700">{ev.severity}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Active Sessions & Account Suspension */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950 flex items-center gap-2">
            <Activity className="w-4 h-4 text-purple-700" /> User Sessions &amp; Revocation
          </h3>
          <div className="max-h-64 overflow-y-auto space-y-2">
            {sessions.map((s) => (
              <div key={s.session_id} className="p-2.5 rounded-xl border border-slate-200 text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{s.email} ({s.role})</div>
                  <div className="text-slate-500">IP: {s.ip_address} • Last Active: {s.last_active_at}</div>
                </div>
                {s.is_revoked ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-600">REVOKED</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => revokeSession(s.session_id)}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950 flex items-center gap-2">
            <UserX className="w-4 h-4 text-red-700" /> Emergency Account Suspension
          </h3>
          <div className="max-h-64 overflow-y-auto space-y-2">
            {users.map((u) => (
              <div key={u.id} className="p-2.5 rounded-xl border border-slate-200 text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{u.email} ({u.role})</div>
                  <div className="text-slate-500">MFA: {u.mfa_enabled ? 'Yes' : 'No'} • Failed attempts: {u.failed_login_count}</div>
                </div>
                {u.id !== user.id && (
                  <button
                    type="button"
                    onClick={() => toggleSuspend(u)}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-white ${
                      u.is_suspended ? 'bg-green-700 hover:bg-green-800' : 'bg-red-700 hover:bg-red-800'
                    }`}
                  >
                    {u.is_suspended ? 'Unsuspend' : 'Suspend'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* API Keys & Encrypted Backups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950">Scoped API Keys &amp; Rotation</h3>
          <form onSubmit={createApiKey} className="flex gap-2">
            <input
              type="text"
              required
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Partner / Service Name"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <button type="submit" className="px-3 py-1.5 rounded-lg bg-purple-700 text-white text-xs font-semibold">
              Issue Key
            </button>
          </form>
          {createdKeySecret && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs flex items-center justify-between gap-2">
              <code className="font-mono break-all">{createdKeySecret}</code>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(createdKeySecret)}
                className="p-1 rounded bg-white border"
                title="Copy API Key"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="space-y-1.5">
            {apiKeys.map((k) => (
              <div key={k.id} className="p-2 rounded-lg border border-slate-200 text-xs flex items-center justify-between">
                <span><strong>{k.key_name}</strong> ({k.key_prefix}...) • {k.scopes}</span>
                {k.is_active ? (
                  <button type="button" onClick={() => revokeApiKey(k.id)} className="text-red-700 font-semibold hover:underline">
                    Revoke
                  </button>
                ) : (
                  <span className="text-slate-400">Revoked</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-purple-950 flex items-center gap-2">
              <Database className="w-4 h-4 text-green-700" /> AES-256-GCM Encrypted Backups
            </h3>
            <button type="button" onClick={createBackup} className="px-3 py-1.5 rounded-lg bg-green-700 text-white text-xs font-semibold">
              Create Backup
            </button>
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {backups.length === 0 ? (
              <p className="text-xs text-slate-500">No backups created yet.</p>
            ) : (
              backups.map((b) => (
                <div key={b.filename} className="p-2 rounded-lg border border-slate-200 text-xs flex items-center justify-between">
                  <span className="font-mono">{b.filename} ({Math.round(b.sizeBytes / 1024)} KB)</span>
                  <button
                    type="button"
                    onClick={() => verifyBackup(b.filename)}
                    className="px-2.5 py-1 rounded bg-purple-100 text-purple-800 font-semibold hover:bg-purple-200"
                  >
                    Test Restore
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
