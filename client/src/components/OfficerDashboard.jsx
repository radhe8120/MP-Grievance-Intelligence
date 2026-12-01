import React, { useEffect, useState } from 'react';
import {
  ShieldAlert, CheckCircle, BrainCircuit, Wrench, Search, Download, AlertTriangle, Settings
} from 'lucide-react';
import { apiFetch } from '../api.js';

export default function OfficerDashboard({ user, taxonomy }) {
  const [complaints, setComplaints] = useState([]);
  const [clusters, setClusters] = useState([]);
  const [interventions, setInterventions] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [summary, setSummary] = useState(null);

  // Filters
  const [search, setSearch] = useState('');
  const [district, setDistrict] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Quick Action drawer state
  const [editing, setEditing] = useState(null);
  const [actionTaken, setActionTaken] = useState('');
  const [infoReq, setInfoReq] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAll = async () => {
    setErr('');
    try {
      const q = new URLSearchParams();
      if (search.trim()) q.set('search', search.trim());
      if (district) q.set('district', district);
      if (departmentId) q.set('department_id', departmentId);
      if (statusFilter) q.set('status', statusFilter);
      if (priorityFilter) q.set('priority', priorityFilter);

      const [cRes, clRes, iRes, offRes, polRes, sumRes] = await Promise.all([
        apiFetch(`/complaints?${q.toString()}`),
        apiFetch('/intelligence/clusters'),
        apiFetch('/intelligence/interventions'),
        apiFetch('/complaints/officers'),
        apiFetch('/complaints/policies'),
        apiFetch('/complaints/dashboard/summary')
      ]);
      setComplaints(cRes.complaints || []);
      setClusters(clRes.clusters || []);
      setInterventions(iRes.interventions || []);
      setOfficers(offRes.officers || []);
      setPolicies(polRes.policies || []);
      setSummary(sumRes);
    } catch (e) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    loadAll();
  }, [district, departmentId, statusFilter, priorityFilter]);

  const updateComplaint = async (id, payload) => {
    await apiFetch(`/complaints/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    setMsg(`Updated complaint #${id}`);
    setEditing(null);
    setActionTaken('');
    setInfoReq('');
    loadAll();
  };

  const verifyCluster = async (id, verification_status) => {
    await apiFetch(`/intelligence/clusters/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ verification_status })
    });
    setMsg(`Cluster #${id} marked as ${verification_status}`);
    loadAll();
  };

  const createIntervention = async (cluster) => {
    await apiFetch('/intelligence/interventions', {
      method: 'POST',
      body: JSON.stringify({
        cluster_id: cluster.id,
        title: `Preventive Action: ${cluster.title_en}`,
        description: cluster.preventive_intervention || 'Field inspection and preventive maintenance',
        department_id: cluster.department_id,
        district: cluster.district
      })
    });
    setMsg(`Created intervention for ${cluster.cluster_code}`);
    loadAll();
  };

  const updatePolicy = async (pol) => {
    await apiFetch(`/complaints/policies/${pol.priority}`, {
      method: 'PUT',
      body: JSON.stringify({
        sla_hours: pol.sla_hours,
        auto_escalate_after_hours: pol.auto_escalate_after_hours,
        repeat_threshold: pol.repeat_threshold
      })
    });
    setMsg(`Updated SLA & Escalation policy for ${pol.priority} priority`);
    loadAll();
  };

  const exportCsv = () => {
    const headers = ['Reference', 'Title', 'District', 'Department', 'Priority', 'Status', 'Escalated'];
    const rows = complaints.map((c) => [
      c.reference_number,
      `"${(c.title || '').replace(/"/g, '""')}"`,
      c.district,
      `"${c.department_name || ''}"`,
      c.priority,
      c.status,
      c.is_escalated ? 'Yes' : 'No'
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mp-grievances-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {msg && <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm font-medium">{msg}</div>}
      {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm font-medium">{err}</div>}

      {/* Officer Summary KPIs */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            ['Total', summary.total, 'text-purple-950'],
            ['Pending', summary.pending, 'text-amber-700'],
            ['In Progress', summary.inProgress, 'text-blue-800'],
            ['Resolved', summary.resolved, 'text-green-800'],
            ['Reopened', summary.reopened, 'text-orange-700'],
            ['Urgent', summary.urgent, 'text-red-700'],
            ['Avg Resolution', `${summary.avgResolutionHours}h`, 'text-indigo-900']
          ].map(([label, val, cls]) => (
            <div key={label} className="bg-white p-3.5 rounded-xl border border-purple-100 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-600 uppercase">{label}</div>
              <div className={`text-xl font-bold mt-1 ${cls}`}>{val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Officer/Admin Complaint Queue + Search & Filters */}
      <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-purple-950">Smart Officer &amp; Admin Complaint Console ({complaints.length})</h2>
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-800 text-white text-xs font-semibold hover:bg-purple-900">
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV Report
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="flex gap-1">
            <input
              type="text"
              aria-label="Search by Reference ID or Title"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Ref ID / Title..."
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
            />
            <button type="button" onClick={loadAll} aria-label="Search complaints" className="px-3 py-1.5 rounded-xl bg-purple-800 text-white text-xs">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <select aria-label="Filter queue by district" value={district} onChange={(e) => setDistrict(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white">
            <option value="">All Districts</option>
            {(taxonomy?.districts || []).map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select aria-label="Filter queue by department" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white">
            <option value="">All Departments</option>
            {(taxonomy?.departments || []).map((d) => <option key={d.id} value={d.id}>{d.name_en}</option>)}
          </select>
          <select aria-label="Filter queue by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white">
            <option value="">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="reopened">Reopened</option>
          </select>
          <select aria-label="Filter queue by priority" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white">
            <option value="">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-600 border-b">
              <tr>
                <th className="py-2 pr-3">Ref</th>
                <th className="py-2 pr-3">Title, AI Summary &amp; Sentiment</th>
                <th className="py-2 pr-3">District</th>
                <th className="py-2 pr-3">Assigned Officer</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {complaints.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-mono text-xs font-semibold text-purple-900">
                    {c.reference_number}
                    {c.is_escalated === 1 && <span className="block text-[10px] text-red-700 font-bold">ESCALATED</span>}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-900 flex items-center gap-1.5">
                      {c.is_emergency === 1 && <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />}
                      {c.title}
                    </div>
                    <div className="text-xs text-slate-600">
                      {c.ai_reason} ({Math.round((c.ai_confidence || 0) * 100)}%) {c.sentiment ? `• Sentiment: ${c.sentiment}` : ''}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-xs">{c.district}</td>
                  <td className="py-3 pr-3 text-xs">
                    <select
                      aria-label={`Assign officer for ${c.reference_number}`}
                      value={c.assigned_officer_id || ''}
                      onChange={(e) => updateComplaint(c.id, { assigned_officer_id: e.target.value || null, workflow_stage: 'assigned_to_department' })}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="">Unassigned</option>
                      {officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </td>
                  <td className="py-3 pr-3 text-xs">
                    <select
                      aria-label={`Update status for ${c.reference_number}`}
                      value={c.status}
                      onChange={(e) => updateComplaint(c.id, { status: e.target.value })}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="submitted">Submitted</option>
                      <option value="under_review">Under Review</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </td>
                  <td className="py-3 text-xs space-x-2 whitespace-nowrap">
                    <button type="button" onClick={() => setEditing(c)} className="text-purple-800 font-semibold hover:underline">
                      Action / Info
                    </button>
                    {!c.is_escalated && (
                      <button
                        type="button"
                        onClick={() => updateComplaint(c.id, { is_escalated: 1, escalated_reason: 'Escalated by supervisory review' })}
                        className="text-red-700 font-semibold hover:underline"
                      >
                        Escalate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Action Taken / Info Request Drawer */}
        {editing && (
          <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm text-purple-950">Record Action / Request Info — {editing.reference_number}</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-xs text-slate-600 hover:underline">Cancel</button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="off-action" className="block text-xs font-semibold text-slate-700 mb-1">Action Taken / Investigation Note</label>
                <input id="off-action" type="text" value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} placeholder="Describe field action taken..." className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white" />
              </div>
              <div>
                <label htmlFor="off-inforeq" className="block text-xs font-semibold text-slate-700 mb-1">Request Additional Citizen Information</label>
                <input id="off-inforeq" type="text" value={infoReq} onChange={(e) => setInfoReq(e.target.value)} placeholder="Optional info needed from citizen..." className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white" />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                updateComplaint(editing.id, {
                  action_taken: actionTaken || editing.action_taken,
                  additional_info_requested: infoReq || editing.additional_info_requested,
                  workflow_stage: actionTaken ? 'action_taken' : 'under_investigation'
                })
              }
              className="px-4 py-1.5 rounded-lg bg-purple-800 text-white text-xs font-semibold hover:bg-purple-900"
            >
              Save &amp; Notify Citizen
            </button>
          </div>
        )}
      </section>

      {/* Configurable Escalation & SLA Policies (Admin Editable) */}
      <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
        <h2 className="text-lg font-bold text-purple-950 flex items-center gap-2">
          <Settings className="w-5 h-5 text-purple-700" aria-hidden="true" />
          Configurable Priority SLA &amp; Escalation Policies
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {policies.map((p, idx) => (
            <div key={p.priority} className="p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="font-bold uppercase text-purple-900 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-orange-700" aria-hidden="true" /> {p.priority}
              </div>
              <div className="flex justify-between items-center">
                <label htmlFor={`sla-${p.priority}`}>Target SLA (hrs):</label>
                <input
                  id={`sla-${p.priority}`}
                  type="number"
                  value={p.sla_hours}
                  onChange={(e) => {
                    const copy = [...policies];
                    copy[idx] = { ...p, sla_hours: Number(e.target.value) };
                    setPolicies(copy);
                  }}
                  className="w-16 rounded border border-slate-300 px-2 py-0.5 text-right"
                  disabled={user?.role !== 'admin'}
                />
              </div>
              <div className="flex justify-between items-center">
                <label htmlFor={`rep-${p.priority}`}>Repeat Alert Threshold:</label>
                <input
                  id={`rep-${p.priority}`}
                  type="number"
                  value={p.repeat_threshold}
                  onChange={(e) => {
                    const copy = [...policies];
                    copy[idx] = { ...p, repeat_threshold: Number(e.target.value) };
                    setPolicies(copy);
                  }}
                  className="w-16 rounded border border-slate-300 px-2 py-0.5 text-right"
                  disabled={user?.role !== 'admin'}
                />
              </div>
              {user?.role === 'admin' && (
                <button type="button" onClick={() => updatePolicy(p)} className="w-full py-1 rounded bg-purple-800 text-white font-semibold hover:bg-purple-900">
                  Save Policy
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Root-Cause Investigation Reports */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BrainCircuit className="w-6 h-6 text-purple-700" aria-hidden="true" />
          <h2 className="text-xl font-bold text-purple-950">Root-Cause &amp; Repeat-Complaint Intelligence</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {clusters.map((cl) => (
            <div key={cl.id} className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-mono font-semibold text-purple-800">{cl.cluster_code}</span>
                  <h3 className="font-bold text-slate-900">{cl.title_en}</h3>
                  <p className="text-xs text-slate-600">{cl.department_name} • {cl.district} • {cl.complaint_count} complaints</p>
                </div>
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${cl.verification_status === 'confirmed' ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>
                  {cl.verification_status === 'confirmed' ? 'Confirmed Finding' : 'AI Hypothesis'}
                </span>
              </div>

              <p className="text-sm text-slate-700">{cl.problem_summary}</p>
              <div className="text-xs bg-slate-50 p-3 rounded-xl space-y-1 border border-slate-200">
                <p><strong>Supporting Evidence:</strong> {cl.supporting_evidence}</p>
                <p><strong>Possible Root Causes:</strong> {cl.possible_root_causes}</p>
                <p><strong>Alternative Explanations:</strong> {cl.alternative_explanations}</p>
                <p><strong>Preventive Intervention:</strong> {cl.preventive_intervention}</p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {cl.verification_status !== 'confirmed' && (
                  <button
                    type="button"
                    onClick={() => verifyCluster(cl.id, 'confirmed')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-800 text-white text-xs font-semibold hover:bg-green-900"
                  >
                    <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" /> Confirm Root Cause
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => createIntervention(cl)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-800 text-white text-xs font-semibold hover:bg-purple-900"
                >
                  <Wrench className="w-3.5 h-3.5" aria-hidden="true" /> Create Intervention
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Active Interventions */}
      <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5">
        <h2 className="text-lg font-bold text-purple-950 mb-3">Preventive Interventions ({interventions.length})</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {interventions.map((iv) => (
            <div key={iv.id} className="p-3.5 rounded-xl border border-slate-200 text-sm">
              <div className="font-semibold text-slate-900">{iv.title}</div>
              <div className="text-xs text-slate-600 mt-0.5">{iv.district} • Status: {iv.status}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
