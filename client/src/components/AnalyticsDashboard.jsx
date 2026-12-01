import React, { useEffect, useRef, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import L from 'leaflet';
import { apiFetch } from '../api.js';
import { Info } from 'lucide-react';

const MP_COORDS = {
  Bhopal: [23.2599, 77.4126],
  Indore: [22.7196, 75.8577],
  Gwalior: [26.2183, 78.1828],
  Jabalpur: [23.1815, 79.9864],
  Ujjain: [23.1765, 75.7885],
  Sagar: [23.8388, 78.7378],
  Rewa: [24.5362, 81.3037],
  Satna: [24.6005, 80.8322]
};

const COLORS = ['#6d28d9', '#15803d', '#ea580c', '#0284c7', '#db2777', '#ca8a04'];

export default function AnalyticsDashboard({ taxonomy }) {
  const [data, setData] = useState(null);
  const [district, setDistrict] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const mapRef = useRef(null);
  const mapInstance = useRef(null);

  const loadAnalytics = async () => {
    const params = new URLSearchParams();
    if (district) params.set('district', district);
    if (departmentId) params.set('department_id', departmentId);
    const res = await apiFetch(`/intelligence/analytics?${params.toString()}`);
    setData(res);
  };

  useEffect(() => {
    loadAnalytics();
  }, [district, departmentId]);

  useEffect(() => {
    if (!data || !mapRef.current) return;
    if (!mapInstance.current) {
      mapInstance.current = L.map(mapRef.current).setView([23.4733, 77.9479], 6);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
      }).addTo(mapInstance.current);
    }
    const map = mapInstance.current;
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker) map.removeLayer(layer);
    });

    (data.byDistrict || []).forEach((d) => {
      const coords = MP_COORDS[d.district];
      if (!coords) return;
      const radius = Math.min(28, 8 + d.count * 3);
      L.circleMarker(coords, {
        radius,
        color: d.repeat_count > 0 ? '#ea580c' : '#5b21b6',
        fillColor: d.repeat_count > 0 ? '#fb923c' : '#8b5cf6',
        fillOpacity: 0.65
      })
        .bindPopup(`<strong>${d.district}</strong><br/>Complaints: ${d.count}<br/>Repeat/Reopened: ${d.repeat_count}<br/>Emergency: ${d.emergency_count}`)
        .addTo(map);
    });
  }, [data]);

  if (!data) return <div className="p-8 text-center text-slate-500">Loading analytics...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
        <div className="flex items-center gap-2 text-xs text-purple-900 bg-purple-50 px-3 py-1.5 rounded-lg border border-purple-200">
          <Info className="w-4 h-4 text-purple-700" />
          <span>
            Data Provenance: <strong>{data.dataProvenance?.actualRecords || 0}</strong> Actual Records |{' '}
            <strong>{data.dataProvenance?.syntheticDemoRecords || 0}</strong> Synthetic Demo Records
          </span>
        </div>
        <div className="flex flex-wrap gap-3">
          <select value={district} onChange={(e) => setDistrict(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm">
            <option value="">All MP Districts</option>
            {(taxonomy?.districts || []).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm">
            <option value="">All Departments</option>
            {(taxonomy?.departments || []).map((d) => (
              <option key={d.id} value={d.id}>{d.name_en}</option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Total Grievances</div>
          <div className="text-3xl font-bold text-purple-900 mt-1">{data.totals?.total || 0}</div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-green-100 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Resolved</div>
          <div className="text-3xl font-bold text-green-700 mt-1">{data.totals?.resolved || 0}</div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-orange-100 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Repeat / Reopened</div>
          <div className="text-3xl font-bold text-orange-600 mt-1">{data.totals?.reopened || 0}</div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-red-100 shadow-sm">
          <div className="text-xs font-semibold text-slate-500 uppercase">Emergency Flagged</div>
          <div className="text-3xl font-bold text-red-600 mt-1">{data.totals?.emergency || 0}</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
          <h4 className="font-bold text-purple-950 mb-4">Department-wise Volume & Repeat Issues</h4>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(data.byDepartment || []).slice(0, 7)}>
                <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="count" name="Total" fill="#6d28d9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="repeat_count" name="Repeat/Reopened" fill="#ea580c" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
          <h4 className="font-bold text-purple-950 mb-4">Status Distribution</h4>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.byStatus || []} dataKey="count" nameKey="status" cx="50%" cy="50%" outerRadius={90} label>
                  {(data.byStatus || []).map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* MP Geographic Intelligence Map */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h4 className="font-bold text-purple-950">Madhya Pradesh District Grievance & Hotspot Map</h4>
          <span className="text-xs text-slate-500">Aggregated district-level view (citizen privacy protected)</span>
        </div>
        <div ref={mapRef} className="h-80 w-full rounded-xl overflow-hidden border border-slate-200 z-0" />
      </div>
    </div>
  );
}
