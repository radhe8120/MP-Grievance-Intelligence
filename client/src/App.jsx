import React, { useEffect, useState } from 'react';
import { apiFetch, getToken, setTokens } from './api.js';
import BannerCarousel from './components/BannerCarousel.jsx';
import ComplaintWizard from './components/ComplaintWizard.jsx';
import AnalyticsDashboard from './components/AnalyticsDashboard.jsx';
import OfficerDashboard from './components/OfficerDashboard.jsx';
import AdminCMS from './components/AdminCMS.jsx';
import SecurityDashboard from './components/SecurityDashboard.jsx';
import {
  Shield, BarChart3, FileText, Settings, LogIn, LogOut, Languages, Search,
  Megaphone, PhoneCall, HelpCircle, Clock, Sun, Moon, ChevronDown, ChevronUp, AlertCircle, ShieldCheck
} from 'lucide-react';

const HELPLINES = [
  { code: '112', labelEn: 'Police / Integrated Emergency', labelHi: 'पुलिस / एकीकृत आपातकाल', color: 'bg-red-50 border-red-200 text-red-900' },
  { code: '108', labelEn: 'Medical Ambulance', labelHi: 'आपातकालीन एम्बुलेंस', color: 'bg-orange-50 border-orange-200 text-orange-900' },
  { code: '1912', labelEn: 'MP Electricity Faults', labelHi: 'मध्य प्रदेश विद्युत हेल्पलाइन', color: 'bg-amber-50 border-amber-200 text-amber-900' },
  { code: '104', labelEn: 'Health Advisory', labelHi: 'स्वास्थ्य सलाह सेवा', color: 'bg-green-50 border-green-200 text-green-900' },
  { code: '181', labelEn: 'MP CM Helpline', labelHi: 'म.प्र. सीएम हेल्पलाइन', color: 'bg-purple-50 border-purple-200 text-purple-900' }
];

export default function App() {
  const [tab, setTab] = useState('portal');
  const [lang, setLang] = useState('en');
  const [highContrast, setHighContrast] = useState(false);
  const [user, setUser] = useState(null);
  const [taxonomy, setTaxonomy] = useState(null);
  const [banners, setBanners] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [openFaq, setOpenFaq] = useState(0);
  const [apiError, setApiError] = useState('');
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);

  const [trackRef, setTrackRef] = useState('');
  const [tracked, setTracked] = useState(null);
  const [trackError, setTrackError] = useState('');
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [loginError, setLoginError] = useState('');
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [mfaCode, setMfaCode] = useState('');
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [regForm, setRegForm] = useState({ name: '', email: '', phone: '', password: '', district: 'Bhopal' });

  const refreshMe = async () => {
    if (!getToken()) return;
    try {
      const res = await apiFetch('/auth/me');
      setUser(res.user);
    } catch {
      setTokens(null, null);
    }
  };

  const loadPublic = async () => {
    setApiError('');
    try {
      const [tax, ban, ann, faqRes] = await Promise.all([
        apiFetch('/taxonomy'),
        apiFetch('/cms/banners'),
        apiFetch('/cms/announcements'),
        apiFetch('/cms/faqs')
      ]);
      setTaxonomy(tax);
      setBanners(ban.banners || []);
      setAnnouncements(ann.announcements || []);
      setFaqs(faqRes.faqs || []);
    } catch (err) {
      setApiError(err.message || 'Backend API is currently unreachable.');
    }
  };

  useEffect(() => {
    loadPublic();
    refreshMe();
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify(loginForm) });
      if (res.mfaRequired) {
        setMfaChallenge(res);
        return;
      }
      setTokens(res.token, res.refreshToken);
      setUser(res.user);
      setTab(res.user.role === 'admin' ? 'security' : res.user.role === 'officer' ? 'officer' : 'portal');
    } catch (err) {
      setLoginError(err.message);
    }
  };

  const handleMfaVerify = async (e) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiFetch('/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({ challengeToken: mfaChallenge.challengeToken, code: mfaCode })
      });
      setTokens(res.token, res.refreshToken);
      setUser(res.user);
      setMfaChallenge(null);
      setMfaCode('');
      setTab(res.user.role === 'admin' ? 'security' : res.user.role === 'officer' ? 'officer' : 'portal');
    } catch (err) {
      setLoginError(err.message);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify(regForm) });
      setTokens(res.token, res.refreshToken);
      setUser(res.user);
      setTab('portal');
    } catch (err) {
      setLoginError(err.message);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout error if token expired
    }
    setTokens(null, null);
    setUser(null);
    setTab('portal');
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

  const scrollToSection = (id) => {
    setTab('portal');
    setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  return (
    <div className={`min-h-screen flex flex-col ${highContrast ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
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
              <>
                <button type="button" onClick={() => setTab('admin')} className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'admin' ? 'bg-purple-700' : 'hover:bg-purple-900'}`}>
                  <Settings className="w-4 h-4 inline mr-1" />Admin CMS
                </button>
                <button type="button" onClick={() => setTab('security')} className={`px-3 py-1.5 rounded-lg font-medium ${tab === 'security' ? 'bg-orange-600' : 'hover:bg-purple-900'}`}>
                  <ShieldCheck className="w-4 h-4 inline mr-1" />Security SOC
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
              className="px-2.5 py-1.5 rounded-lg bg-purple-900 hover:bg-purple-800 border border-purple-700 text-xs font-semibold"
            >
              <Languages className="w-3.5 h-3.5 inline mr-1" />{lang === 'en' ? 'हिंदी' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => setHighContrast((c) => !c)}
              aria-label="Toggle contrast mode"
              className="p-1.5 rounded-lg bg-purple-900 hover:bg-purple-800 border border-purple-700"
              title="Toggle Contrast"
            >
              {highContrast ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-purple-200" />}
            </button>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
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
        {apiError && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
              <span><strong>Connection Notice:</strong> {apiError}. Ensure the backend server is running on port 5000.</span>
            </div>
            <button type="button" onClick={loadPublic} className="px-3 py-1 rounded-lg bg-red-700 text-white text-xs font-semibold">
              Retry
            </button>
          </div>
        )}

        {tab === 'portal' && (
          <>
            {/* 1. Six-Image Promotional Carousel */}
            <BannerCarousel banners={banners} lang={lang} />

            {/* Quick Section Jump Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-purple-900 text-white p-3.5 rounded-2xl shadow-sm">
              <div className="text-xs sm:text-sm font-semibold px-2">
                {lang === 'hi'
                  ? 'मध्य प्रदेश सार्वजनिक शिकायत इंटेलिजेंस पोर्टल'
                  : 'Madhya Pradesh Public Grievance & Root-Cause Portal'}
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <button type="button" onClick={() => scrollToSection('front-dashboard')} className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition">
                  {lang === 'hi' ? 'लाइव डैशबोर्ड और मैप' : 'Live Dashboard & Map'}
                </button>
                <button type="button" onClick={() => scrollToSection('public-info')} className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition">
                  {lang === 'hi' ? 'सार्वजनिक सूचना व हेल्पलाइन' : 'Public Info & Helplines'}
                </button>
                <button type="button" onClick={() => scrollToSection('track-grievance')} className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition">
                  {lang === 'hi' ? 'शिकायत ट्रैक करें' : 'Track Status'}
                </button>
                <button type="button" onClick={() => scrollToSection('register-grievance')} className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 transition">
                  {lang === 'hi' ? '+ शिकायत दर्ज करें' : '+ Register Complaint'}
                </button>
              </div>
            </div>

            {/* 2. Front Page Advanced Dashboard & Geographic Map */}
            <section id="front-dashboard" className="space-y-3 scroll-mt-20">
              <AnalyticsDashboard key={dashboardRefreshKey} taxonomy={taxonomy} lang={lang} />
            </section>

            {/* 3. Public Information Hub (Announcements, Helplines, Department SLAs, FAQs) */}
            <section id="public-info" className="space-y-6 scroll-mt-20">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-purple-950 flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-orange-600" />
                  {lang === 'hi' ? 'सार्वजनिक सूचना केंद्र एवं नागरिक चार्टर' : 'Public Information Hub & Citizen Charter'}
                </h2>
              </div>

              {/* Emergency Helplines */}
              <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-purple-950">
                  <PhoneCall className="w-4 h-4 text-red-600" />
                  {lang === 'hi' ? 'आपातकालीन और नागरिक हेल्पलाइन नंबर (मध्य प्रदेश)' : 'Madhya Pradesh Emergency & Citizen Helplines'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {HELPLINES.map((h) => (
                    <div key={h.code} className={`p-3 rounded-xl border ${h.color}`}>
                      <div className="text-xl font-extrabold">{h.code}</div>
                      <div className="text-xs font-medium mt-0.5">{lang === 'hi' ? h.labelHi : h.labelEn}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Announcements */}
                <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
                  <h3 className="font-bold text-purple-950 flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-purple-700" />
                    {lang === 'hi' ? 'सार्वजनिक घोषणाएं एवं अपडेट' : 'Public Announcements & Updates'}
                  </h3>
                  <div className="space-y-3">
                    {announcements.length ? (
                      announcements.map((a) => (
                        <div key={a.id} className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-100 space-y-1">
                          <div className="font-semibold text-sm text-purple-950">{lang === 'hi' ? a.title_hi : a.title_en}</div>
                          <p className="text-xs text-slate-700 leading-relaxed">{lang === 'hi' ? a.content_hi : a.content_en}</p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500">No active public announcements.</p>
                    )}
                  </div>
                </div>

                {/* FAQs */}
                <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
                  <h3 className="font-bold text-purple-950 flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-green-700" />
                    {lang === 'hi' ? 'अक्सर पूछे जाने वाले प्रश्न (FAQ)' : 'Frequently Asked Questions'}
                  </h3>
                  <div className="space-y-2">
                    {faqs.map((f, idx) => (
                      <div key={f.id} className="border border-slate-200 rounded-xl overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                          className="w-full flex items-center justify-between p-3 text-left text-sm font-semibold text-slate-900 bg-slate-50 hover:bg-purple-50"
                        >
                          <span>{lang === 'hi' ? f.question_hi : f.question_en}</span>
                          {openFaq === idx ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                        </button>
                        {openFaq === idx && (
                          <div className="p-3 text-xs text-slate-700 bg-white border-t border-slate-100 leading-relaxed">
                            {lang === 'hi' ? f.answer_hi : f.answer_en}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 11-Department SLA Charter */}
              <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 space-y-3">
                <h3 className="font-bold text-purple-950 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-purple-700" />
                  {lang === 'hi' ? 'विभागवार सेवा मानक (SLA चार्टर)' : 'Department Service Standards (11-Department SLA Charter)'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(taxonomy?.departments || []).map((d) => (
                    <div key={d.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">{lang === 'hi' ? d.name_hi : d.name_en}</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 shrink-0">
                        {d.sla_hours}h SLA
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 4. Track Complaint Bar */}
            <section id="track-grievance" className="bg-white rounded-2xl border border-purple-100 shadow-sm p-5 scroll-mt-20">
              <form onSubmit={handleTrack} className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-bold text-purple-950">
                  {lang === 'hi' ? 'शिकायत स्थिति ट्रैक करें:' : 'Track Grievance Status:'}
                </span>
                <input
                  type="text"
                  value={trackRef}
                  onChange={(e) => setTrackRef(e.target.value)}
                  placeholder="Enter Reference No. (e.g. MPG-2026-1001)"
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
                />
                <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-700 text-white text-sm font-semibold hover:bg-purple-800">
                  <Search className="w-4 h-4" /> Track
                </button>
              </form>
              {trackError && <p className="mt-2 text-xs text-red-600">{trackError}</p>}
              {tracked && (
                <div className="mt-3 p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-sm text-slate-900 flex flex-wrap gap-4 justify-between">
                  <div><strong>{tracked.reference_number}</strong>: {tracked.title}</div>
                  <div>District: <strong>{tracked.district}</strong> | Department: <strong>{tracked.department_name}</strong> | Status: <strong className="uppercase text-purple-800">{tracked.status}</strong></div>
                </div>
              )}
            </section>

            {/* 5. 7-Step Smart Complaint Registration Form */}
            <section id="register-grievance" className="scroll-mt-20">
              <ComplaintWizard
                taxonomy={taxonomy}
                lang={lang}
                onSubmitted={() => setDashboardRefreshKey((k) => k + 1)}
              />
            </section>
          </>
        )}

        {tab === 'analytics' && <AnalyticsDashboard taxonomy={taxonomy} lang={lang} />}
        {tab === 'officer' && user && <OfficerDashboard user={user} />}
        {tab === 'admin' && user?.role === 'admin' && <AdminCMS onBannersUpdated={loadPublic} />}
        {tab === 'security' && user?.role === 'admin' && <SecurityDashboard user={user} onUserRefresh={refreshMe} />}

        {tab === 'login' && (
          <div className="max-w-md mx-auto bg-white rounded-2xl border border-purple-100 shadow-sm p-6 space-y-4 text-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-purple-950">
                {mfaChallenge ? 'MFA Verification' : authMode === 'login' ? 'Zero Trust Sign In' : 'Citizen Registration'}
              </h2>
              {!mfaChallenge && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode((m) => (m === 'login' ? 'register' : 'login'));
                    setLoginError('');
                  }}
                  className="text-xs font-semibold text-purple-700 hover:underline"
                >
                  {authMode === 'login' ? 'Create Account' : 'Back to Sign In'}
                </button>
              )}
            </div>

            {mfaChallenge ? (
              <form onSubmit={handleMfaVerify} className="space-y-3">
                <p className="text-xs text-slate-600">
                  Enter the 6-digit verification code from your {mfaChallenge.mfaMethod === 'email_otp' ? 'Email OTP' : 'TOTP Authenticator'}.
                </p>
                <input
                  type="text"
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="6-digit code"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
                />
                {loginError && <p className="text-xs text-red-600">{loginError}</p>}
                <button type="submit" className="w-full py-2.5 rounded-xl bg-purple-700 text-white font-semibold text-sm hover:bg-purple-800">
                  Verify &amp; Continue
                </button>
              </form>
            ) : authMode === 'login' ? (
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
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <input
                  type="text"
                  required
                  value={regForm.name}
                  onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                  placeholder="Full Name"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <input
                  type="email"
                  required
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                  placeholder="Email"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <input
                  type="tel"
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                  placeholder="Phone (encrypted at rest)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                  placeholder="Strong Password (10+ chars, upper, lower, digit, symbol)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
                {loginError && <p className="text-xs text-red-600">{loginError}</p>}
                <button type="submit" className="w-full py-2.5 rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800">
                  Register Secure Account
                </button>
              </form>
            )}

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
