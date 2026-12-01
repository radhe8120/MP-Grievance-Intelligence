import React, { useEffect, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, FileUp, Sparkles, ArrowRight, ArrowLeft, MapPin, Save
} from 'lucide-react';
import { apiFetch } from '../api.js';

const DRAFT_KEY = 'mp_grievance_draft_v2';

const STEPS = [
  { en: 'Citizen Details', hi: 'नागरिक विवरण' },
  { en: 'Department & Category', hi: 'विभाग एवं श्रेणी' },
  { en: 'Complaint Details', hi: 'शिकायत विवरण' },
  { en: 'Location & Date', hi: 'स्थान एवं दिनांक' },
  { en: 'Documents', hi: 'दस्तावेज़' },
  { en: 'Review & Submit', hi: 'समीक्षा एवं सबमिट' }
];

export default function ComplaintWizard({ taxonomy, lang = 'en', user = null, onSubmitted }) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore storage errors
    }
    return {
      fullName: user?.name || '',
      mobile: '',
      email: user?.email || '',
      department_id: '',
      category_id: '',
      subcategory_id: '',
      title: '',
      description: '',
      incidentDate: '',
      district: user?.district || 'Bhopal',
      tehsil: '',
      villageWard: '',
      location_area: '',
      geoLat: '',
      geoLng: ''
    };
  });
  const [files, setFiles] = useState([]);
  const [aiPreview, setAiPreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [draftSavedAt, setDraftSavedAt] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
      setDraftSavedAt(new Date().toLocaleTimeString());
    } catch {
      // ignore storage errors
    }
  }, [form]);

  const departments = taxonomy?.departments || [];
  const categories = (taxonomy?.categories || []).filter((c) => String(c.department_id) === String(form.department_id));
  const subcategories = (taxonomy?.subcategories || []).filter((s) => String(s.category_id) === String(form.category_id));
  const districts = taxonomy?.districts || ['Bhopal', 'Indore', 'Gwalior', 'Jabalpur'];
  const selectedCat = (taxonomy?.categories || []).find((c) => String(c.id) === String(form.category_id));

  const runAiSuggest = async () => {
    if (!form.title.trim() && !form.description.trim()) return;
    try {
      const data = await apiFetch('/intelligence/classify', {
        method: 'POST',
        body: JSON.stringify({ title: form.title, description: form.description, district: form.district })
      });
      setAiPreview(data);
    } catch {
      // non-blocking
    }
  };

  const applyAiSuggestion = () => {
    if (!aiPreview) return;
    setForm((f) => ({
      ...f,
      department_id: aiPreview.predictedDepartment?.id || f.department_id,
      category_id: aiPreview.predictedCategory?.id || f.category_id,
      subcategory_id: aiPreview.predictedSubcategory?.id || f.subcategory_id
    }));
  };

  const captureGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          geoLat: pos.coords.latitude.toFixed(5),
          geoLng: pos.coords.longitude.toFixed(5)
        }));
      },
      () => setError('Location permission denied; you may enter address manually.')
    );
  };

  const handleSubmit = async () => {
    setError('');
    if (!form.title.trim() || !form.description.trim() || !form.district) {
      setError('Please enter complaint subject, detailed description, and district.');
      return;
    }
    setSubmitting(true);
    setUploadProgress(35);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) fd.append(k, v);
      });
      files.forEach((f) => fd.append('documents', f));
      setUploadProgress(70);

      const data = await apiFetch('/complaints', { method: 'POST', body: fd });
      setUploadProgress(100);
      localStorage.removeItem(DRAFT_KEY);
      setResult(data);
      if (onSubmitted) onSubmitted(data);
    } catch (err) {
      setError(err.message);
      setUploadProgress(0);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="bg-white rounded-2xl border border-green-200 shadow-sm p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-3 text-green-800">
          <CheckCircle2 className="w-8 h-8 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-xl font-bold">
              {lang === 'hi' ? 'शिकायत सफलतापूर्वक दर्ज की गई!' : 'Complaint Registered Successfully!'}
            </h3>
            <p className="text-sm text-slate-700">
              Tracking ID: <span className="font-mono font-bold text-purple-900">{result.referenceNumber}</span>
              {result.expectedResolutionAt && (
                <span className="ml-2 text-xs text-slate-600">
                  (Target SLA: {new Date(result.expectedResolutionAt).toLocaleDateString()})
                </span>
              )}
            </p>
          </div>
        </div>
        {result.aiClassification?.summary && (
          <div className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-xs text-slate-800 space-y-1">
            <p><strong>AI Summary:</strong> {result.aiClassification.summary}</p>
            <p><strong>Sentiment:</strong> {result.aiClassification.sentiment} • <strong>Suggested Priority:</strong> {result.aiClassification.suggestedPriority}</p>
          </div>
        )}
        {result.aiClassification?.isEmergency && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0 text-red-600" aria-hidden="true" />
            <div>
              <p className="font-semibold">Emergency Safety Guidance</p>
              <p>{lang === 'hi' ? result.aiClassification.emergencyGuidance?.hi : result.aiClassification.emergencyGuidance?.en}</p>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            setResult(null);
            setStep(0);
            setFiles([]);
            setAiPreview(null);
            setUploadProgress(0);
          }}
          className="px-4 py-2 rounded-xl bg-purple-800 text-white text-sm font-semibold hover:bg-purple-900"
        >
          {lang === 'hi' ? 'नई शिकायत दर्ज करें' : 'Register Another Complaint'}
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-xl font-bold text-purple-950">
            {lang === 'hi' ? 'स्मार्ट शिकायत पंजीकरण फॉर्म' : 'Smart Grievance Registration Form'}
          </h3>
          {draftSavedAt && (
            <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
              <Save className="w-3 h-3" aria-hidden="true" /> Draft auto-saved locally ({draftSavedAt})
            </p>
          )}
        </div>
        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-purple-100 text-purple-900">
          Step {step + 1} / {STEPS.length}: {lang === 'hi' ? STEPS[step].hi : STEPS[step].en}
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full bg-purple-100 h-2 rounded-full mb-6 overflow-hidden" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={STEPS.length} aria-label="Form completion progress">
        <div className="bg-gradient-to-r from-purple-700 to-orange-600 h-2 transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      </div>

      {selectedCat?.is_emergency === 1 && (
        <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">{lang === 'hi' ? 'आपातकालीन सुरक्षा सूचना' : 'Emergency Safety Notice'}</p>
            <p>{lang === 'hi' ? selectedCat.emergency_guidance_hi : selectedCat.emergency_guidance_en}</p>
          </div>
        </div>
      )}

      {step === 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cw-name" className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
            <input id="cw-name" type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Your full name" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cw-mobile" className="block text-sm font-medium text-slate-700 mb-1">Mobile Number (Encrypted)</label>
            <input id="cw-mobile" type="tel" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="10-digit mobile" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cw-email" className="block text-sm font-medium text-slate-700 mb-1">Email Address (Encrypted)</label>
            <input id="cw-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="email@example.com" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cw-dept" className="block text-sm font-medium text-slate-700 mb-1">Department / Category</label>
            <select
              id="cw-dept"
              value={form.department_id}
              onChange={(e) => setForm({ ...form, department_id: e.target.value, category_id: '', subcategory_id: '' })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
            >
              <option value="">-- Let AI Auto-Suggest or Choose --</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{lang === 'hi' ? d.name_hi : d.name_en}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cw-cat" className="block text-sm font-medium text-slate-700 mb-1">Complaint Category</label>
            <select
              id="cw-cat"
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value, subcategory_id: '' })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
              disabled={!categories.length}
            >
              <option value="">-- Select Category --</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{lang === 'hi' ? c.name_hi : c.name_en}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cw-sub" className="block text-sm font-medium text-slate-700 mb-1">Subcategory</label>
            <select
              id="cw-sub"
              value={form.subcategory_id}
              onChange={(e) => setForm({ ...form, subcategory_id: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
              disabled={!subcategories.length}
            >
              <option value="">-- Select Subcategory --</option>
              {subcategories.map((s) => (
                <option key={s.id} value={s.id}>{lang === 'hi' ? s.name_hi : s.name_en}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div>
            <label htmlFor="cw-title" className="block text-sm font-medium text-slate-700 mb-1">
              {lang === 'hi' ? 'शिकायत का विषय (हिंदी या अंग्रेजी में)' : 'Complaint Subject (Hindi or English)'}
            </label>
            <input
              id="cw-title"
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Main water pipeline leaking in Ward 14"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="cw-desc" className="block text-sm font-medium text-slate-700 mb-1">
              {lang === 'hi' ? 'विस्तृत विवरण' : 'Detailed Complaint Description'}
            </label>
            <textarea
              id="cw-desc"
              rows={4}
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              onBlur={runAiSuggest}
              placeholder="Describe what happened, duration, and affected citizens..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={runAiSuggest}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg bg-purple-100 text-purple-900 hover:bg-purple-200"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            {lang === 'hi' ? 'AI विश्लेषण और डुप्लीकेट जांच' : 'Run AI Triage & Duplicate Check'}
          </button>

          {aiPreview && (
            <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 text-sm space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-purple-950">
                  AI Prediction ({Math.round(aiPreview.confidence * 100)}% confidence • Sentiment: {aiPreview.sentiment})
                </span>
                <button type="button" onClick={applyAiSuggestion} className="text-xs font-bold text-orange-800 hover:underline">
                  Apply Department Suggestion
                </button>
              </div>
              <p className="text-xs text-slate-700">
                {aiPreview.predictedDepartment?.name_en} → {aiPreview.predictedCategory?.name_en} → {aiPreview.predictedSubcategory?.name_en}
              </p>
              <p className="text-xs text-slate-600">{aiPreview.explainableReason}</p>
              {aiPreview.similarComplaints?.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <strong>Similar / Potential Duplicate Notice:</strong> Matches {aiPreview.similarComplaints.map((s) => `${s.referenceNumber} (${Math.round(s.similarityScore * 100)}%)`).join(', ')}. You may still submit — legitimate complaints are never auto-rejected.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cw-district" className="block text-sm font-medium text-slate-700 mb-1">District (Madhya Pradesh)</label>
            <select id="cw-district" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white">
              {districts.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="cw-tehsil" className="block text-sm font-medium text-slate-700 mb-1">Tehsil / Block</label>
            <input id="cw-tehsil" type="text" value={form.tehsil} onChange={(e) => setForm({ ...form, tehsil: e.target.value })} placeholder="e.g., Huzur" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cw-ward" className="block text-sm font-medium text-slate-700 mb-1">Village / Ward</label>
            <input id="cw-ward" type="text" value={form.villageWard} onChange={(e) => setForm({ ...form, villageWard: e.target.value })} placeholder="e.g., Ward 14" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cw-date" className="block text-sm font-medium text-slate-700 mb-1">Incident Date</label>
            <input id="cw-date" type="date" value={form.incidentDate} onChange={(e) => setForm({ ...form, incidentDate: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </div>
          <div>
            <label htmlFor="cw-loc" className="block text-sm font-medium text-slate-700 mb-1">Landmark / Street Address</label>
            <input id="cw-loc" type="text" value={form.location_area} onChange={(e) => setForm({ ...form, location_area: e.target.value })} placeholder="Encrypted at rest" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm" />
          </div>
          <div className="flex flex-col justify-end">
            <button type="button" onClick={captureGps} className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-purple-300 bg-purple-50 text-purple-900 text-xs font-semibold hover:bg-purple-100">
              <MapPin className="w-4 h-4" aria-hidden="true" />
              {form.geoLat ? `GPS: ${form.geoLat}, ${form.geoLng}` : 'Optional: Capture GPS'}
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-3">
          <label htmlFor="cw-files" className="flex flex-col items-center justify-center border-2 border-dashed border-purple-300 rounded-xl p-6 cursor-pointer hover:bg-purple-50/50">
            <FileUp className="w-8 h-8 text-purple-700 mb-2" aria-hidden="true" />
            <span className="text-sm font-medium text-purple-950">Upload Supporting Documents (JPG, PNG, WEBP, PDF — max 5MB each)</span>
            <input
              id="cw-files"
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              className="sr-only"
              onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 3))}
            />
          </label>
          {files.length > 0 && (
            <ul className="text-xs text-slate-700 space-y-1">
              {files.map((f, idx) => (
                <li key={idx} className="px-3 py-1.5 bg-slate-100 rounded-lg">{f.name} ({Math.round(f.size / 1024)} KB)</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {step === 5 && (
        <div className="space-y-3 text-sm bg-slate-50 p-4 rounded-xl border border-slate-200">
          <p><span className="font-semibold">Citizen:</span> {form.fullName || 'Anonymous'} {form.mobile ? `(${form.mobile})` : ''}</p>
          <p><span className="font-semibold">Subject:</span> {form.title || '—'}</p>
          <p><span className="font-semibold">Description:</span> {form.description || '—'}</p>
          <p><span className="font-semibold">Location:</span> {form.district} {form.tehsil && `• ${form.tehsil}`} {form.villageWard && `• ${form.villageWard}`}</p>
          <p><span className="font-semibold">Documents:</span> {files.length} file(s)</p>
          {uploadProgress > 0 && (
            <div className="w-full bg-purple-100 h-2 rounded-full overflow-hidden">
              <div className="bg-green-700 h-2 transition-all" style={{ width: `${uploadProgress}%` }} />
            </div>
          )}
        </div>
      )}

      {error && <p className="mt-4 text-sm text-red-700 font-medium" role="alert">{error}</p>}

      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium disabled:opacity-40"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back
        </button>

        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-purple-800 text-white text-sm font-semibold hover:bg-purple-900"
          >
            Next <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-green-800 text-white text-sm font-semibold hover:bg-green-900 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Grievance'}
          </button>
        )}
      </div>
    </div>
  );
}
