import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, Legend,
  ComposedChart, Area, Line, CartesianGrid
} from 'recharts';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { apiFetch } from '../api.js';
import {
  Info, AlertTriangle, Activity, CheckCircle2, Flame, Layers, RefreshCw, MapPin,
  BrainCircuit, ShieldCheck, ArrowLeftRight
} from 'lucide-react';

const MP_COORDS = {
  Bhopal: [23.2599, 77.4126],
  Indore: [22.7196, 75.8577],
  Gwalior: [26.2183, 78.1828],
  Jabalpur: [23.1815, 79.9864],
  Ujjain: [23.1765, 75.7885],
  Sagar: [23.8388, 78.7378],
  Rewa: [24.5362, 81.3037],
  Satna: [24.6005, 80.8322],
  Dewas: [22.9676, 76.0534],
  Ratlam: [23.3315, 75.0367],
  Chhindwara: [22.0574, 78.9382],
  Khandwa: [21.8314, 76.3498],
  Katni: [23.8343, 80.3894],
  Singrauli: [24.1992, 82.6645],
  Vidisha: [23.5251, 77.8081],
  Sehore: [23.2032, 77.0844],
  Morena: [26.4947, 77.9940],
  Bhind: [26.5645, 78.7873],
  Guna: [24.6465, 77.3113],
  Shivpuri: [25.4234, 77.6615],
  Damoh: [23.8323, 79.4387],
  Chhatarpur: [24.9164, 79.5812],
  Mandsaur: [24.0718, 75.0699],
  Neemuch: [24.4764, 74.8624],
  Hoshangabad: [22.7519, 77.7289],
  Betul: [21.9016, 77.8961],
  Balaghat: [21.8129, 80.1838],
  Seoni: [22.0869, 79.5435]
};

const COLORS = ['#6d28d9', '#15803d', '#c2410c', '#0369a1', '#be185d', '#a16207'];

export default function AnalyticsDashboard({ taxonomy, lang = 'en', compactHeader = false }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Interactive Filters
  const [district, setDistrict] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [days, setDays] = useState('all');

  // District Comparison & Map Layer State
  const [compareA, setCompareA] = useState('Bhopal');
  const [compareB, setCompareB] = useState('Indore');
  const [mapLayer, setMapLayer] = useState('all'); // 'all' | 'repeat' | 'emergency'
  const [selectedDistrictStats, setSelectedDistrictStats] = useState(null);
  const [mapVisible, setMapVisible] = useState(false);

  const mapRef = useRef(null);
  const mapInstance = useRef(null);

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (district) params.set('district', district);
      if (departmentId) params.set('department_id', departmentId);
      if (statusFilter) params.set('status', statusFilter);
      if (days && days !== 'all') params.set('days', days);

      const res = await apiFetch(`/intelligence/analytics?${params.toString()}`);
      setData(res);
      if (res.byDistrict?.length) {
        setSelectedDistrictStats((prev) => {
          if (prev) {
            const updated = res.byDistrict.find((x) => x.district === prev.district);
            if (updated) return updated;
          }
          return res.byDistrict[0];
        });
      } else {
        setSelectedDistrictStats(null);
      }
    } catch (err) {
      setError(err.message || 'Unable to load analytics data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, [district, departmentId, statusFilter, days]);

  // Lazy-mount Leaflet map only when scrolled near the map viewport to reduce TBT/network work on initial load
  useEffect(() => {
    if (!mapRef.current || mapVisible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setMapVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setMapVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    obs.observe(mapRef.current);
    return () => obs.disconnect();
  }, [data, mapVisible]);

  // Clean Leaflet Map Setup & Marker Sync
  useEffect(() => {
    if (!data || !mapRef.current || !mapVisible) return;

    if (!mapInstance.current) {
      mapInstance.current = L.map(mapRef.current, { scrollWheelZoom: false }).setView([23.4733, 77.9479], 6);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
      }).addTo(mapInstance.current);
    }

    const map = mapInstance.current;
    setTimeout(() => map.invalidateSize(), 150);

    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker) map.removeLayer(layer);
    });

    (data.byDistrict || []).forEach((d) => {
      const coords = MP_COORDS[d.district];
      if (!coords) return;

      if (mapLayer === 'repeat' && !d.repeat_count) return;
      if (mapLayer === 'emergency' && !d.emergency_count) return;

      const metric =
        mapLayer === 'repeat' ? d.repeat_count : mapLayer === 'emergency' ? d.emergency_count : d.count;
      const radius = Math.min(30, 9 + metric * 3.5);
      const color =
        mapLayer === 'emergency' || d.emergency_count > 0
          ? '#dc2626'
          : d.repeat_count > 0
          ? '#c2410c'
          : '#5b21b6';
      const fillColor =
        mapLayer === 'emergency' || d.emergency_count > 0
          ? '#f87171'
          : d.repeat_count > 0
          ? '#fb923c'
          : '#8b5cf6';

      const marker = L.circleMarker(coords, {
        radius,
        color,
        weight: 2,
        fillColor,
        fillOpacity: 0.7
      })
        .bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;">
            <strong>${d.district} District</strong><br/>
            Total Grievances: <b>${d.count}</b><br/>
            Resolved: <b>${d.resolved_count || 0}</b><br/>
            Repeat / Reopened: <b>${d.repeat_count || 0}</b><br/>
            Emergency Flagged: <b>${d.emergency_count || 0}</b>
          </div>`
        )
        .addTo(map);

      marker.on('click', () => setSelectedDistrictStats(d));
    });
  }, [data, mapLayer, mapVisible]);

  useEffect(() => {
    return () => {
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, []);

  if (error && !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" aria-hidden="true" />
        <p className="text-sm font-semibold text-red-900">Unable to load Dashboard &amp; Map Analytics</p>
        <p className="text-xs text-red-700">{error}</p>
        <button
          type="button"
          onClick={loadAnalytics}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Retry
        </button>
      </div>
    );
  }

  const districtStatsA = (data?.byDistrict || []).find((d) => d.district === compareA) || {
    district: compareA,
    count: 0,
    resolved_count: 0,
    repeat_count: 0,
    emergency_count: 0
  };
  const districtStatsB = (data?.byDistrict || []).find((d) => d.district === compareB) || {
    district: compareB,
    count: 0,
    resolved_count: 0,
    repeat_count: 0,
    emergency_count: 0
  };

  const comparisonChartData = [
    { metric: 'Total', [compareA]: districtStatsA.count, [compareB]: districtStatsB.count },
    { metric: 'Resolved', [compareA]: districtStatsA.resolved_count || 0, [compareB]: districtStatsB.resolved_count || 0 },
    { metric: 'Repeat', [compareA]: districtStatsA.repeat_count || 0, [compareB]: districtStatsB.repeat_count || 0 },
    { metric: 'Emergency', [compareA]: districtStatsA.emergency_count || 0, [compareB]: districtStatsB.emergency_count || 0 }
  ];

  return (
    <div className="space-y-6">
      {/* Header + Filters + Provenance */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-purple-100 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!compactHeader ? (
            <div>
              <h2 className="text-xl font-bold text-purple-950">
                {lang === 'hi' ? 'उन्नत शिकायत और मूल-कारण इंटेलिजेंस डैशबोर्ड' : 'Advanced Grievance & Root-Cause Intelligence Dashboard'}
              </h2>
              <p className="text-xs text-slate-600">
                {lang === 'hi'
                  ? 'वास्तविक डेटा, सिंथेटिक डेमो डेटा और AI पूर्वानुमान स्पष्ट रूप से अलग दिखाए गए हैं'
                  : 'Real-time Madhya Pradesh civic telemetry — Actual records, Synthetic Demo records, and AI predictions clearly distinguished'}
              </p>
            </div>
          ) : (
            <h2 className="text-sm font-bold text-purple-950">
              {lang === 'hi' ? 'लाइव सार्वजनिक डैशबोर्ड और फ़िल्टर' : 'Live Public Telemetry & Intelligence Filters'}
            </h2>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs text-purple-950 bg-purple-50 px-3 py-1.5 rounded-xl border border-purple-200">
            <Info className="w-4 h-4 text-purple-700 shrink-0" aria-hidden="true" />
            <span>
              Actual: <strong>{data?.dataProvenance?.actualRecords ?? '—'}</strong> | Synthetic Demo:{' '}
              <strong>{data?.dataProvenance?.syntheticDemoRecords ?? '—'}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            aria-label="Filter by District"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900"
          >
            <option value="">All MP Districts</option>
            {(taxonomy?.districts || Object.keys(MP_COORDS)).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Department"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900"
          >
            <option value="">All 11 Departments</option>
            {(taxonomy?.departments || []).map((d) => (
              <option key={d.id} value={d.id}>{lang === 'hi' ? d.name_hi : d.name_en}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900"
          >
            <option value="">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="reopened">Reopened</option>
          </select>

          <select
            aria-label="Filter by Date Range"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900"
          >
            <option value="all">All Time</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>
        </div>
      </div>

      {/* 6 KPI Summary Cards (fixed height prevents CLS during data load) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm min-h-[88px]">
          <div className="text-[11px] font-semibold text-slate-600 uppercase flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-purple-700" aria-hidden="true" /> Total Grievances
          </div>
          <div className="text-2xl font-bold text-purple-950 mt-1">{loading && !data ? '—' : data?.totals?.total || 0}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-green-100 shadow-sm min-h-[88px]">
          <div className="text-[11px] font-semibold text-slate-600 uppercase flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-green-700" aria-hidden="true" /> Resolution Rate
          </div>
          <div className="text-2xl font-bold text-green-800 mt-1">
            {loading && !data ? '—' : `${data?.totals?.resolution_rate || 0}%`}
            {data && <span className="text-xs font-normal text-slate-600 ml-1">({data.totals?.resolved || 0})</span>}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-orange-100 shadow-sm min-h-[88px]">
          <div className="text-[11px] font-semibold text-slate-600 uppercase flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-orange-700" aria-hidden="true" /> Repeat / Reopened
          </div>
          <div className="text-2xl font-bold text-orange-700 mt-1">{loading && !data ? '—' : data?.totals?.reopened || 0}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-red-100 shadow-sm min-h-[88px]">
          <div className="text-[11px] font-semibold text-slate-600 uppercase flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-red-700" aria-hidden="true" /> Emergency Flagged
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1">{loading && !data ? '—' : data?.totals?.emergency || 0}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm min-h-[88px]">
          <div className="text-[11px] font-semibold text-slate-600 uppercase flex items-center gap-1">
            <BrainCircuit className="w-3.5 h-3.5 text-purple-700" aria-hidden="true" /> Root-Cause Clusters
          </div>
          <div className="text-2xl font-bold text-purple-900 mt-1">{loading && !data ? '—' : data?.totals?.active_clusters || 0}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-indigo-100 shadow-sm min-h-[88px]">
          <div className="text-[11px] font-semibold text-slate-600 uppercase flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" /> Avg AI Confidence
          </div>
          <div className="text-2xl font-bold text-indigo-900 mt-1">
            {loading && !data ? '—' : `${Math.round((data?.totals?.avg_confidence || 0) * 100)}%`}
          </div>
        </div>
      </div>

      {/* Interactive Trend Chart + Department Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-bold text-purple-950">Grievance Trend: Historical vs AI Projection</h3>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900 font-medium">
              Dashed = AI Trend Baseline
            </span>
          </div>
          <div className="h-72" role="region" aria-label="Complaint volume trend chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data?.trends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Area isAnimationActive={false} type="monotone" dataKey="complaints" name="Actual Complaints" fill="#ede9fe" stroke="#6d28d9" strokeWidth={2} />
                <Line isAnimationActive={false} type="monotone" dataKey="resolved" name="Resolved" stroke="#15803d" strokeWidth={2} />
                <Bar isAnimationActive={false} dataKey="reopened" name="Reopened" fill="#c2410c" barSize={14} radius={[4, 4, 0, 0]} />
                <Line isAnimationActive={false} type="monotone" dataKey="aiProjected" name="AI Projected Baseline" stroke="#0369a1" strokeDasharray="5 5" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
          <h3 className="font-bold text-purple-950 mb-3">Department Comparison &amp; Repeat Issues</h3>
          <div className="h-72" role="region" aria-label="Department comparison chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(data?.byDepartment || []).slice(0, 8)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="department" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={60} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar isAnimationActive={false} dataKey="count" name="Total" fill="#6d28d9" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="resolved_count" name="Resolved" fill="#15803d" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="repeat_count" name="Repeat/Reopened" fill="#c2410c" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Breakdown + Status Distribution + District Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
          <h3 className="font-bold text-purple-950 mb-3">Top Complaint Categories</h3>
          <div className="h-64" role="region" aria-label="Top complaint categories chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.byCategory || []} layout="vertical">
                <XAxis type="number" allowDecimals={false} />
                <YAxis dataKey="category" type="category" width={125} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar isAnimationActive={false} dataKey="count" name="Complaints" fill="#6d28d9" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm">
          <h3 className="font-bold text-purple-950 mb-3">Status &amp; Priority Mix</h3>
          <div className="h-52" role="region" aria-label="Complaint status distribution chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.byStatus || []} layout="vertical">
                <XAxis type="number" allowDecimals={false} />
                <YAxis dataKey="status" type="category" width={95} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar isAnimationActive={false} dataKey="count" name="Count" radius={[0, 4, 4, 0]}>
                  {(data?.byStatus || []).map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-2 mt-2 justify-center">
            {(data?.byPriority || []).map((p) => (
              <span key={p.priority} className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 font-semibold uppercase">
                {p.priority}: {p.count}
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950 flex items-center gap-1.5">
            <ArrowLeftRight className="w-4 h-4 text-purple-700" aria-hidden="true" /> District Comparison
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Select first district to compare"
              value={compareA}
              onChange={(e) => setCompareA(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white"
            >
              {(taxonomy?.districts || Object.keys(MP_COORDS)).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              aria-label="Select second district to compare"
              value={compareB}
              onChange={(e) => setCompareB(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white"
            >
              {(taxonomy?.districts || Object.keys(MP_COORDS)).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="h-52" role="region" aria-label="District comparison chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonChartData}>
                <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar isAnimationActive={false} dataKey={compareA} fill="#6d28d9" radius={[4, 4, 0, 0]} />
                <Bar isAnimationActive={false} dataKey={compareB} fill="#c2410c" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Emerging Root-Cause Hotspots & Intervention Effectiveness */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-purple-950">Repeat Complaint Hotspots &amp; Emerging Root-Cause Clusters</h3>
            <span className="text-[11px] text-slate-600">AI Hypotheses clearly marked vs Confirmed Findings</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(data?.hotspots || []).map((h) => (
              <div key={h.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-purple-900">{h.cluster_code}</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      h.verification_status === 'confirmed'
                        ? 'bg-green-100 text-green-900'
                        : h.verification_status === 'under_investigation'
                        ? 'bg-blue-100 text-blue-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {h.verification_status === 'confirmed'
                      ? 'Confirmed Finding'
                      : h.verification_status === 'under_investigation'
                      ? 'Under Investigation'
                      : 'AI Hypothesis'}
                  </span>
                </div>
                <div className="font-semibold text-sm text-slate-900">{lang === 'hi' ? h.title_hi : h.title_en}</div>
                <div className="text-xs text-slate-700">
                  {h.district} • {h.department_name} • <strong>{h.complaint_count}</strong> complaints ({Math.round((h.reopened_rate || 0) * 100)}% reopened)
                </div>
                {h.is_synthetic === 1 && (
                  <span className="inline-block text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 font-medium">
                    Synthetic Demo Pattern
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-3">
          <h3 className="font-bold text-purple-950">Preventive Intervention Effectiveness</h3>
          <div className="space-y-3">
            {(data?.interventions || []).map((iv) => (
              <div key={iv.id} className="p-3 rounded-xl border border-slate-200 space-y-1.5">
                <div className="flex justify-between text-xs font-semibold text-slate-900">
                  <span>{iv.title}</span>
                  <span className="text-green-800">{iv.effectiveness_score ? `${iv.effectiveness_score}%` : iv.status}</span>
                </div>
                <div className="text-[11px] text-slate-600">{iv.district} • {iv.department_name}</div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-2 bg-gradient-to-r from-purple-700 to-green-700"
                    style={{ width: `${Math.min(100, iv.effectiveness_score || 35)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* MP Geographic Intelligence Map + District Clickable Inspector */}
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-purple-950 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-purple-700" aria-hidden="true" /> Madhya Pradesh Geographic Intelligence Map
            </h3>
            <p className="text-xs text-slate-600">
              Aggregated district-level hotspots (citizen names, addresses, and personal coordinates are never exposed)
            </p>
          </div>
          <div className="flex items-center gap-1.5 bg-purple-50 p-1 rounded-xl border border-purple-100 text-xs font-semibold">
            <Layers className="w-3.5 h-3.5 text-purple-700 ml-1.5" aria-hidden="true" />
            {[
              ['all', 'All Density'],
              ['repeat', 'Repeat Hotspots'],
              ['emergency', 'Emergency Alerts']
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMapLayer(k)}
                className={`px-2.5 py-1.5 rounded-lg transition ${
                  mapLayer === k ? 'bg-purple-800 text-white' : 'text-purple-950 hover:bg-purple-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <div
              ref={mapRef}
              aria-label="Madhya Pradesh interactive district grievance map"
              className="h-80 sm:h-96 w-full rounded-xl overflow-hidden border border-slate-200 z-0 bg-purple-50 flex items-center justify-center text-xs text-purple-800"
            >
              {!mapVisible && 'Scroll to load interactive Madhya Pradesh map...'}
            </div>
          </div>
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-purple-50 border border-purple-200">
              <div className="text-xs font-bold uppercase text-purple-900 mb-1">District Inspector</div>
              {selectedDistrictStats ? (
                <div className="space-y-1 text-sm">
                  <div className="text-lg font-bold text-purple-950">{selectedDistrictStats.district}</div>
                  <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                    <div className="bg-white p-2 rounded-lg border border-purple-100">
                      <span className="text-slate-600 block">Total</span>
                      <strong className="text-base text-purple-950">{selectedDistrictStats.count}</strong>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-green-100">
                      <span className="text-slate-600 block">Resolved</span>
                      <strong className="text-base text-green-800">{selectedDistrictStats.resolved_count || 0}</strong>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-orange-100">
                      <span className="text-slate-600 block">Repeat/Reopened</span>
                      <strong className="text-base text-orange-700">{selectedDistrictStats.repeat_count || 0}</strong>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-red-100">
                      <span className="text-slate-600 block">Emergency</span>
                      <strong className="text-base text-red-700">{selectedDistrictStats.emergency_count || 0}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-600">Select a district marker or chip below to view aggregated statistics.</p>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {(data?.byDistrict || []).map((d) => (
                <button
                  key={d.district}
                  type="button"
                  onClick={() => setSelectedDistrictStats(d)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition ${
                    selectedDistrictStats?.district === d.district
                      ? 'bg-purple-800 text-white border-purple-800'
                      : 'bg-white hover:bg-purple-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <span className="font-semibold">{d.district}</span>
                  <span>{d.count} complaints • {d.repeat_count || 0} repeat</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
