import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { Save, ShieldCheck } from 'lucide-react';

export default function AdminCMS({ onBannersUpdated }) {
  const [banners, setBanners] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    setErr('');
    try {
      const [bRes, aRes] = await Promise.all([
        apiFetch('/cms/banners?all=true'),
        apiFetch('/cms/audit-logs')
      ]);
      setBanners(bRes.banners || []);
      setAuditLogs(aRes.logs || []);
    } catch (e) {
      setErr(e.message || 'Failed to load CMS data');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateBanner = async (b, file) => {
    setErr('');
    try {
      const fd = new FormData();
      fd.append('title_en', b.title_en);
      fd.append('title_hi', b.title_hi);
      fd.append('message_en', b.message_en);
      fd.append('message_hi', b.message_hi);
      fd.append('is_active', b.is_active ? '1' : '0');
      if (file) fd.append('image', file);

      await apiFetch(`/cms/banners/${b.slot_number}`, { method: 'PUT', body: fd });
      setMsg(`Saved Banner Slot #${b.slot_number}`);
      await load();
      if (onBannersUpdated) onBannersUpdated();
    } catch (e) {
      setErr(e.message || 'Failed to update banner');
    }
  };

  return (
    <div className="space-y-8">
      {msg && <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm font-medium">{msg}</div>}
      {err && <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium">{err}</div>}

      <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-6 space-y-4">
        <h3 className="text-xl font-bold text-purple-950">6-Slot Homepage Promotional Banner Manager</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {banners.map((b, idx) => (
            <div key={b.slot_number} className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-purple-900">Slot #{b.slot_number}</span>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={Boolean(b.is_active)}
                    onChange={(e) => {
                      const copy = [...banners];
                      copy[idx] = { ...b, is_active: e.target.checked ? 1 : 0 };
                      setBanners(copy);
                    }}
                  />
                  Active
                </label>
              </div>
              <input
                type="text"
                value={b.title_en}
                onChange={(e) => {
                  const copy = [...banners];
                  copy[idx] = { ...b, title_en: e.target.value };
                  setBanners(copy);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                placeholder="English Title"
              />
              <textarea
                rows={2}
                value={b.message_hi}
                onChange={(e) => {
                  const copy = [...banners];
                  copy[idx] = { ...b, message_hi: e.target.value };
                  setBanners(copy);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                placeholder="Hindi Message"
              />
              <div className="flex items-center justify-between gap-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    if (e.target.files?.[0]) updateBanner(b, e.target.files[0]);
                  }}
                  className="text-xs text-slate-600"
                />
                <button
                  type="button"
                  onClick={() => updateBanner(b)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-700 text-white text-xs font-semibold hover:bg-purple-800"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-6">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="w-5 h-5 text-green-700" />
          <h3 className="text-lg font-bold text-purple-950">Security & Administrative Audit Logs</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="uppercase text-slate-500 border-b">
              <tr>
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 text-slate-500">{l.created_at}</td>
                  <td className="py-2 pr-3">{l.user_email || 'Anonymous'} ({l.user_role || 'public'})</td>
                  <td className="py-2 pr-3 font-semibold text-purple-800">{l.action}</td>
                  <td className="py-2">{l.entity_type} #{l.entity_id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
