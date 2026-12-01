import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Sparkles, ArrowRight, ArrowLeft } from 'lucide-react';
import { apiFetch } from '../api.js';

const STEPS = [
  { en: 'Department', hi: 'विभाग' },
  { en: 'Category', hi: 'श्रेणी' },
  { en: 'Subcategory', hi: 'उप-श्रेणी' },
  { en: 'Description', hi: 'विवरण' },
  { en: 'District & Location', hi: 'जिला एवं स्थान' },
  { en: 'Documents', hi: 'दस्तावेज़' },
  { en: 'Review & Submit', hi: 'समीक्षा एवं सबमिट' }
];

export default function ComplaintWizard({ taxonomy, lang = 'en', onSubmitted }) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    department_id: '',
    category_id: '',
    subcategory_id: '',
    title: '',
    description: '',
    district: 'Bhopal',
    location_area: ''
  });
  const [files, setFiles] = useState([]);
  const [aiPreview, setAiPreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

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

  const handleSubmit = async () => {
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null) fd.append(k, v);
      });
      files.forEach((f) => fd.append('documents', f));

      const data = await apiFetch('/complaints', { method: 'POST', body: fd });
      setResult(data);
      if (onSubmitted) onSubmitted(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="bg-white rounded-2xl border border-green-200 shadow-sm p-6 sm:p-8 space-y-4">
        <div className="flex items-center gap-3 text-green-700">
          <CheckCircle2 className="w-8 h-8" />
          <div>
            <h3 className="text-xl font-bold">
              {lang === 'hi' ? 'शिकायत सफलतापूर्वक दर्ज की गई!' : 'Complaint Registered Successfully!'}
            </h3>
            <p className="text-sm text-slate-600">
              Reference Number: <span className="font-mono font-bold text-purple-800">{result.referenceNumber}</span>
            </p>
          </div>
        </div>
        {result.aiClassification?.isEmergency && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0 text-red-600" />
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
            setForm({ department_id: '', category_id: '', subcategory_id: '', title: '', description: '', district: 'Bhopal', location_area: '' });
            setFiles([]);
            setAiPreview(null);
          }}
          className="px-4 py-2 rounded-lg bg-purple-700 text-white text-sm font-medium hover:bg-purple-800"
        >
          {lang === 'hi' ? 'नई शिकायत दर्ज करें' : 'Register Another Complaint'}
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-purple-100 shadow-sm p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
        <h3 className="text-xl font-bold text-purple-950">
          {lang === 'hi' ? 'नई शिकायत दर्ज करें (7-चरणीय फॉर्म)' : 'Register Grievance (7-Step Smart Form)'}
        </h3>
        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-purple-100 text-purple-800">
          Step {step + 1} / {STEPS.length}: {lang === 'hi' ? STEPS[step].hi : STEPS[step].en}
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full bg-purple-100 h-2 rounded-full mb-6 overflow-hidden">
        <div className="bg-gradient-to-r from-purple-700 to-orange-500 h-2 transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      </div>

      {selectedCat?.is_emergency === 1 && (
        <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">{lang === 'hi' ? 'आपातकालीन सुरक्षा सूचना' : 'Emergency Safety Notice'}</p>
            <p>{lang === 'hi' ? selectedCat.emergency_guidance_hi : selectedCat.emergency_guidance_en}</p>
          </div>
        </div>
      )}

      {step === 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {departments.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setForm({ ...form, department_id: d.id, category_id: '', subcategory_id: '' })}
              className={`p-3.5 rounded-xl border text-left transition ${
                String(form.department_id) === String(d.id)
                  ? 'border-purple-700 bg-purple-50 ring-2 ring-purple-300'
                  : 'border-slate-200 hover:border-purple-300'
              }`}
            >
              <div className="font-semibold text-sm text-purple-950">{lang === 'hi' ? d.name_hi : d.name_en}</div>
              <div className="text-xs text-slate-500 mt-1">SLA: {d.sla_hours}h</div>
            </button>
          ))}
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setForm({ ...form, category_id: c.id, subcategory_id: '' })}
              className={`p-4 rounded-xl border text-left transition ${
                String(form.category_id) === String(c.id)
                  ? 'border-purple-700 bg-purple-50 ring-2 ring-purple-300'
                  : 'border-slate-200 hover:border-purple-300'
              }`}
            >
              <div className="font-semibold text-sm text-purple-950">{lang === 'hi' ? c.name_hi : c.name_en}</div>
              {c.is_emergency === 1 && <span className="inline-block mt-1 text-[11px] px-2 py-0.5 rounded bg-red-100 text-red-700 font-semibold">Emergency Flagged</span>}
            </button>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {subcategories.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setForm({ ...form, subcategory_id: s.id })}
              className={`p-3.5 rounded-xl border text-left transition ${
                String(form.subcategory_id) === String(s.id)
                  ? 'border-purple-700 bg-purple-50 ring-2 ring-purple-300'
                  : 'border-slate-200 hover:border-purple-300'
              }`}
            >
              <div className="font-medium text-sm text-slate-900">{lang === 'hi' ? s.name_hi : s.name_en}</div>
            </button>
          ))}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {lang === 'hi' ? 'शिकायत का शीर्षक (हिंदी या अंग्रेजी में)' : 'Complaint Title (Hindi or English)'}
            </label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Main water pipeline leaking in Ward 14 / वार्ड 14 में पानी की पाइपलाइन फूटी है"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {lang === 'hi' ? 'विस्तृत विवरण' : 'Detailed Description'}
            </label>
            <textarea
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              onBlur={runAiSuggest}
              placeholder="Describe the issue, duration, and impact..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>
          <button
            type="button"
            onClick={runAiSuggest}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-purple-100 text-purple-800 hover:bg-purple-200"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {lang === 'hi' ? 'AI स्मार्ट सुझाव प्राप्त करें' : 'Get AI Smart Category Suggestion'}
          </button>

          {aiPreview && (
            <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 text-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-purple-900">AI Prediction ({Math.round(aiPreview.confidence * 100)}% confidence)</span>
                <button type="button" onClick={applyAiSuggestion} className="text-xs font-semibold text-orange-600 hover:underline">
                  Apply Suggestion
                </button>
              </div>
              <p className="text-xs text-slate-700">
                {aiPreview.predictedDepartment?.name_en} → {aiPreview.predictedCategory?.name_en} → {aiPreview.predictedSubcategory?.name_en}
              </p>
              <p className="text-xs text-slate-600">{aiPreview.explainableReason}</p>
            </div>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">District (Madhya Pradesh)</label>
            <select
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            >
              {districts.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Ward / Locality / Landmark</label>
            <input
              type="text"
              value={form.location_area}
              onChange={(e) => setForm({ ...form, location_area: e.target.value })}
              placeholder="e.g., Kolar Road Ward 14"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
      )}

      {step === 5 && (
        <div className="space-y-3">
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-purple-300 rounded-xl p-6 cursor-pointer hover:bg-purple-50/50">
            <FileUp className="w-8 h-8 text-purple-600 mb-2" />
            <span className="text-sm font-medium text-purple-900">Upload supporting documents (JPG, PNG, WEBP, PDF — max 5MB)</span>
            <input
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              className="hidden"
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

      {step === 6 && (
        <div className="space-y-3 text-sm bg-slate-50 p-4 rounded-xl border border-slate-200">
          <p><span className="font-semibold">Title:</span> {form.title || '—'}</p>
          <p><span className="font-semibold">Description:</span> {form.description || '—'}</p>
          <p><span className="font-semibold">District & Area:</span> {form.district} {form.location_area ? `(${form.location_area})` : ''}</p>
          <p><span className="font-semibold">Attachments:</span> {files.length} file(s)</p>
        </div>
      )}

      {error && <p className="mt-4 text-sm text-red-600 font-medium">{error}</p>}

      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium disabled:opacity-40"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>

        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-purple-700 text-white text-sm font-semibold hover:bg-purple-800"
          >
            Next <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-6 py-2 rounded-xl bg-green-700 text-white text-sm font-semibold hover:bg-green-800 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Grievance'}
          </button>
        )}
      </div>
    </div>
  );
}
