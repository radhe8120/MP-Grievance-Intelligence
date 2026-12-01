import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { Bell, CheckCircle2, FileUp, Star, RotateCcw, Clock } from 'lucide-react';

const WORKFLOW_STAGES = [
  ['submitted', '1. Submitted'],
  ['initial_verification', '2. Initial Verification'],
  ['assigned_to_department', '3. Assigned'],
  ['under_investigation', '4. Investigation'],
  ['action_taken', '5. Action Taken'],
  ['resolution_submitted', '6. Resolution Submitted'],
  ['citizen_feedback', '7. Citizen Feedback'],
  ['closed', '8. Closed']
];

export default function CitizenPortalHub({ user, refreshTrigger }) {
  const [complaints, setComplaints] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [selected, setSelected] = useState(null);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = async () => {
    if (!user) return;
    try {
      const [cRes, nRes] = await Promise.all([
        apiFetch('/complaints'),
        apiFetch('/complaints/notifications/my')
      ]);
      setComplaints(cRes.complaints || []);
      setNotifications(nRes.notifications || []);
    } catch (e) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    loadData();
  }, [user, refreshTrigger]);

  const openDetails = async (id) => {
    const res = await apiFetch(`/complaints/${id}/details`);
    setSelected(res.complaint);
  };

  const markRead = async (nid) => {
    await apiFetch(`/complaints/notifications/${nid}/read`, { method: 'PATCH' });
    loadData();
  };

  const uploadAdditionalEvidence = async (id, fileList) => {
    if (!fileList?.length) return;
    setErr('');
    try {
      const fd = new FormData();
      Array.from(fileList).slice(0, 3).forEach((f) => fd.append('documents', f));
      await apiFetch(`/complaints/${id}/evidence`, { method: 'POST', body: fd });
      setMsg('Additional supporting evidence uploaded safely.');
      openDetails(id);
    } catch (e) {
      setErr(e.message);
    }
  };

  const submitRating = async (id, reopen = false) => {
    setErr('');
    try {
      await apiFetch(`/complaints/${id}/feedback-rating`, {
        method: 'POST',
        body: JSON.stringify({ rating, feedback, reopen })
      });
      setMsg(reopen ? 'Reopening request submitted.' : 'Thank you! Resolution rating & feedback recorded.');
      setFeedback('');
      loadData();
      openDetails(id);
    } catch (e) {
      setErr(e.message);
    }
  };

  if (!user) return null;

  return (
    <section aria-label="My Complaints & Notifications" className="space-y-6">
      {msg && <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm">{err}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* My Complaints */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
          <h3 className="text-lg font-bold text-purple-950">My Grievances &amp; History ({complaints.length})</h3>
          {complaints.length === 0 ? (
            <p className="text-xs text-slate-600">You have not filed any complaints under this account yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {complaints.map((c) => (
                <div key={c.id} className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2 hover:bg-purple-50/40">
                  <div>
                    <div className="font-mono text-xs font-bold text-purple-900">{c.reference_number}</div>
                    <div className="font-semibold text-sm text-slate-900">{c.title}</div>
                    <div className="text-xs text-slate-600">
                      {c.district} • {c.department_name || c.ai_predicted_department} • Status: <strong className="uppercase">{c.status}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openDetails(c.id)}
                    className="px-3 py-1.5 rounded-lg bg-purple-800 text-white text-xs font-semibold hover:bg-purple-900"
                  >
                    Timeline &amp; Evidence
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
          <h3 className="text-lg font-bold text-purple-950 flex items-center gap-2">
            <Bell className="w-4 h-4 text-orange-700" aria-hidden="true" />
            Notifications ({notifications.filter((n) => !n.is_read).length} unread)
          </h3>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-600">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <div key={n.id} className={`p-3 rounded-xl border text-xs space-y-1 ${n.is_read ? 'bg-slate-50 border-slate-200' : 'bg-purple-50 border-purple-200'}`}>
                  <div className="font-semibold text-slate-900">{n.title}</div>
                  <p className="text-slate-700">{n.message}</p>
                  {!n.is_read && (
                    <button type="button" onClick={() => markRead(n.id)} className="text-purple-800 font-semibold hover:underline">
                      Mark as read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Selected Complaint 8-Stage Timeline, Additional Evidence & Rating */}
      {selected && (
        <div className="bg-white rounded-2xl border border-purple-200 shadow-sm p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-xs font-bold text-purple-900">{selected.reference_number}</span>
              <h3 className="text-lg font-bold text-slate-900">{selected.title}</h3>
              {selected.additional_info_requested && (
                <p className="text-xs text-orange-800 font-semibold mt-1">
                  Officer Info Request: {selected.additional_info_requested}
                </p>
              )}
            </div>
            <button type="button" onClick={() => setSelected(null)} className="text-xs text-slate-600 hover:underline">
              Close Details
            </button>
          </div>

          {/* 8-Stage Timeline Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {WORKFLOW_STAGES.map(([code, label]) => {
              const activeIdx = WORKFLOW_STAGES.findIndex(([c]) => c === selected.workflow_stage);
              const myIdx = WORKFLOW_STAGES.findIndex(([c]) => c === code);
              const done = myIdx <= (activeIdx === -1 ? 0 : activeIdx);
              return (
                <div key={code} className={`p-2 rounded-lg border text-[11px] font-semibold text-center ${done ? 'bg-green-50 border-green-300 text-green-900' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
                  {label}
                </div>
              );
            })}
          </div>

          {/* History Log */}
          <div className="space-y-2">
            <h4 className="text-sm font-bold text-purple-950 flex items-center gap-1.5">
              <Clock className="w-4 h-4" aria-hidden="true" /> Status History
            </h4>
            <ul className="space-y-1.5 text-xs">
              {(selected.history || []).map((h) => (
                <li key={h.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex justify-between gap-2">
                  <span><strong>{h.stage}</strong>: {h.note}</span>
                  <span className="text-slate-500 shrink-0">{h.created_at}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Upload Additional Evidence + Feedback/Rating */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t">
            <div className="space-y-2">
              <label htmlFor="extra-ev" className="text-sm font-bold text-purple-950 block">Upload Additional Supporting Evidence</label>
              <input
                id="extra-ev"
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.pdf"
                onChange={(e) => uploadAdditionalEvidence(selected.id, e.target.files)}
                className="text-xs text-slate-700 block w-full"
              />
              <div className="text-xs text-slate-600">
                Attached Documents: {(selected.documents || []).map((d) => d.original_name).join(', ') || 'None'}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-bold text-purple-950 flex items-center gap-1.5">
                <Star className="w-4 h-4 text-amber-600" aria-hidden="true" /> Resolution Feedback &amp; Reopening
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="rating-select" className="text-xs text-slate-700">Satisfaction Rating:</label>
                <select id="rating-select" value={rating} onChange={(e) => setRating(Number(e.target.value))} className="rounded border border-slate-300 px-2 py-1 text-xs">
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5 Stars</option>)}
                </select>
              </div>
              <textarea
                rows={2}
                aria-label="Feedback comment"
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Share feedback on resolution quality..."
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => submitRating(selected.id, false)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-800 text-white text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Submit Rating
                </button>
                {selected.status === 'resolved' && (
                  <button type="button" onClick={() => submitRating(selected.id, true)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-700 text-white text-xs font-semibold">
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Reopen Complaint
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
