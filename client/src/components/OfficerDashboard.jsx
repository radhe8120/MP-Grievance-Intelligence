import React, { useEffect, useState } from 'react';
import { ShieldAlert, CheckCircle, BrainCircuit, Wrench } from 'lucide-react';
import { apiFetch } from '../api.js';

export default function OfficerDashboard({ user }) {
  const [complaints, setComplaints] = useState([]);
  const [clusters, setClusters] = useState([]);
  const [interventions, setInterventions] = useState([]);
  const [msg, setMsg] = useState('');

  const loadAll = async () => {
    const [cRes, clRes, iRes] = await Promise.all([
      apiFetch('/complaints'),
      apiFetch('/intelligence/clusters'),
      apiFetch('/intelligence/interventions')
    ]);
    setComplaints(cRes.complaints || []);
    setClusters(clRes.clusters || []);
    setInterventions(iRes.interventions || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const updateStatus = async (id, status) => {
    await apiFetch(`/complaints/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    setMsg(`Updated complaint #${id} to ${status}`);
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

  return (
    <div className="space-y-8">
      {msg && (
        <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-800 text-sm font-medium">
          {msg}
        </div>
      )}

      {/* Root-Cause Investigation Reports */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BrainCircuit className="w-6 h-6 text-purple-700" />
          <h3 className="text-xl font-bold text-purple-950">Root-Cause & Repeat-Complaint Intelligence</h3>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {clusters.map((cl) => (
            <div key={cl.id} className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-mono font-semibold text-purple-700">{cl.cluster_code}</span>
                  <h4 className="font-bold text-slate-900">{cl.title_en}</h4>
                  <p className="text-xs text-slate-500">{cl.department_name} • {cl.district} • {cl.complaint_count} complaints</p>
                </div>
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                    cl.verification_status === 'confirmed'
                      ? 'bg-green-100 text-green-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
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
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-700 text-white text-xs font-semibold hover:bg-green-800"
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> Confirm Root Cause
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => createIntervention(cl)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-700 text-white text-xs font-semibold hover:bg-purple-800"
                >
                  <Wrench className="w-3.5 h-3.5" /> Create Intervention
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Officer Complaint Queue */}
      <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5">
        <h3 className="text-lg font-bold text-purple-950 mb-4">Smart Officer Grievance Queue ({complaints.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b">
              <tr>
                <th className="py-2 pr-3">Ref</th>
                <th className="py-2 pr-3">Title & AI Reason</th>
                <th className="py-2 pr-3">District</th>
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Quick Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {complaints.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-3 font-mono text-xs font-semibold text-purple-800">{c.reference_number}</td>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-900 flex items-center gap-1.5">
                      {c.is_emergency === 1 && <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />}
                      {c.title}
                    </div>
                    <div className="text-xs text-slate-500">{c.ai_reason} ({Math.round((c.ai_confidence || 0) * 100)}%)</div>
                  </td>
                  <td className="py-3 pr-3 text-xs">{c.district}</td>
                  <td className="py-3 pr-3 text-xs font-semibold uppercase">{c.priority}</td>
                  <td className="py-3 pr-3 text-xs">{c.status}</td>
                  <td className="py-3">
                    <select
                      value={c.status}
                      onChange={(e) => updateStatus(c.id, e.target.value)}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="submitted">Submitted</option>
                      <option value="under_review">Under Review</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Interventions */}
      <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5">
        <h3 className="text-lg font-bold text-purple-950 mb-3">Preventive Interventions ({interventions.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {interventions.map((iv) => (
            <div key={iv.id} className="p-3.5 rounded-xl border border-slate-200 text-sm">
              <div className="font-semibold text-slate-900">{iv.title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{iv.district} • Status: {iv.status}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
