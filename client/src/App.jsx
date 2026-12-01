import React, { useEffect, useState } from 'react';
import { apiFetch, getToken, setToken } from './api.js';
import BannerCarousel from './components/BannerCarousel.jsx';
import ComplaintWizard from './components/ComplaintWizard.jsx';
import AnalyticsDashboard from './components/AnalyticsDashboard.jsx';
import OfficerDashboard from './components/OfficerDashboard.jsx';
import AdminCMS from './components/AdminCMS.jsx';
import { Shield, BarChart3, FileText, Settings, LogIn, LogOut, Languages, Search } from 'lucide-react';

export default function App() {
  const [tab, setTab] = useState('portal');
  const [lang, setLang] = useState('en');
  const [user, setUser] = useState(null);
  const [taxonomy, setTaxonomy] = useState(null);
  const [banners, setBanners] = useState([]);
  const [trackRef, setTrackRef] = useState('');
  const [tracked, setTracked] = useState(null);
  const [trackError, setTrackError] = useState('');
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [loginError, setLoginError] = useState('');

  const loadPublic = async () => {
    const [tax, ban] = await Promise.all([apiFetch('/taxonomy'), apiFetch('/cms/banners')]);
    setTaxonomy(tax);
    setBanners(ban.banners || []);
  };

  useEffect(() => {
    loadPublic();
    if (getToken()) {
      apiFetch('/auth/me')
        .then((res) => setUser(res.user))
        .catch(() => setToken(null));
    }
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      setToken(res.token);
      setUser(res.user);
      setTab(res.user.role === 'admin' ? 'admin' : res.user.role === 'officer' ? 'officer' : 'portal');
    } catch (err) {
      setLoginError(err.message);
    }
  };

  const handleTrack = async (e) => {
    e.preventDefault();
    setTrackError('');
    setTracked(null);
    try {
      const res = await apiFetch(`/complaints/track/${encodeURIComponent(trackRef)}`);
      setTracked(res.complaint);
    } catch (err) {
      setTrackError(err.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="bg-purple-950 text-white shadow-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-green-600 flex items-center justify-center font-bold text-lg shadow">
              MP
            </div>
            <div>
              <h1 className="font-bold text-base sm:text-lg leading-tight">MP Grievance Intelligence AI</h1>
              <p className="text-[11px] text-purple-200">Don&apos;t Just Resolve Complaints. Eliminate Their Root Causes.</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <button type="button" onClick={() => setTab('portal')} className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'portal' ? 'bg-purple-700' : 'hover:bg-purple-900'}`}>
              <FileText className="w-4 h-4 inline mr-1" />Citizen Portal
            </button>
            <button type="button" onClick={() => setTab('analytics')} className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'analytics' ? 'bg-purple-700' : 'hover:bg-purple-900'}`}>
              <BarChart3 className="w-4 h-4 inline mr-1" />Analytics &amp; Map
            </button>
            {(user?.role === 'officer' || user?.role === 'admin') && (
              <button type="button" onClick={() => setTab('officer')} className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'officer' ? 'bg-purple-700' : 'hover:bg-purple-900'}`}>
                <Shield className="w-4 h-4 inline mr-1" />Officer Hub
              </button>
            )}
            {user?.role === 'admin' && (
              <button type="button" onClick={() => setTab('admin')} className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'admin' ? 'bg-purple-700' : 'hover:bg-purple-900'}`}>
                <Settings className="w-4 h-4 inline mr-1" />Admin CMS
              </button>
            )}
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
              className="px-2.5 py-1.5 rounded-lg bg-purple-900 hover:bg-purple-800 border border-purple-700 text-xs font-semibold"
            >
              <Languages className="w-3.5 h-3.5 inline mr-1" />{lang === 'en' ? 'हिंदी' : 'EN'}
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setToken(null);
                  setUser(null);
                  setTab('portal');
                }}
                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-xs font-semibold"
              >
                <LogOut className="w-3.5 h-3.5 inline mr-1" />Logout ({user.role})
              </button>
            ) : (
              <button type="button" onClick={() => setTab('login')} className="px-3 py-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-xs font-semibold">
                <LogIn className="w-3.5 h-3.5 inline mr-1" />Sign In
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-8">
        {tab === 'portal' && (
          <>
            <BannerCarousel banners={banners} lang={lang} />

            {/* Track Complaint Bar */}
            <section className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5">
              <form onSubmit={handleTrack} className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-bold text-purple-950">Track Grievance Status:</span>
                <input
                  type="text"
                  value={trackRef}
                  onChange={(e) => setTrackRef(e.target.value)}
                  placeholder="Enter Reference No. (e.g. MPG-2026-1001)"
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-700 text-white text-sm font-semibold hover:bg-purple-800">
                  <Search className="w-4 h-4" /> Track
                </button>
              </form>
              {trackError && <p className="mt-2 text-xs text-red-600">{trackError}</p>}
              {tracked && (
                <div className="mt-3 p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-sm flex flex-wrap gap-4 justify-between">
                  <div><strong>{tracked.reference_number}</strong>: {tracked.title}</div>
                  <div>District: <strong>{tracked.district}</strong> | Status: <strong className="uppercase text-purple-800">{tracked.status}</strong></div>
                </div>
              )}
            </section>

            <ComplaintWizard taxonomy={taxonomy} lang={lang} />
          </>
        )}

        {tab === 'analytics' && <AnalyticsDashboard taxonomy={taxonomy} />}
        {tab === 'officer' && user && <OfficerDashboard user={user} />}
        {tab === 'admin' && user?.role === 'admin' && <AdminCMS onBannersUpdated={loadPublic} />}

        {tab === 'login' && (
          <div className="max-w-md mx-auto bg-white rounded-2xl border border-purple-100 shadow-sm p-6 space-y-4">
            <h2 className="text-xl font-bold text-purple-950">Sign In to MP Grievance Intelligence</h2>
            <form onSubmit={handleLogin} className="space-y-3">
              <input
                type="email"
                required
                value={loginForm.email}
                onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                placeholder="Email"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              <input
                type="password"
                required
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                placeholder="Password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
              {loginError && <p className="text-xs text-red-600">{loginError}</p>}
              <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-700 text-white font-semibold text-sm hover:bg-purple-800">
                Sign In
              </button>
            </form>
            <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl space-y-1">
              <p className="font-semibold text-slate-700">Demo Accounts:</p>
              <p>Citizen: citizen@mp.gov.in / Citizen@123</p>
              <p>Officer: officer@mp.gov.in / Officer@123</p>
              <p>Admin: admin@mp.gov.in / Admin@123</p>
            </div>
          </div>
        )}
      </main>

      <footer className="bg-purple-950 text-purple-200 text-xs py-4 text-center">
        MP Grievance Intelligence AI V2 • Madhya Pradesh, India • Citizen Privacy Protected
      </footer>
    </div>
  );
}
