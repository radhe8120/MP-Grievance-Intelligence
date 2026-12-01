import { getDb } from '../db/database.js';
import { MP_DISTRICTS } from '../db/seed.js';

const MODEL_VERSION = 'mp-nlp-v2.2-hierarchical';
const AI_CACHE = new Map();
const AI_CACHE_MAX = 200;
const AI_CACHE_TTL_MS = 5 * 60 * 1000;

const KEYWORD_RULES = [
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'WATER_SUPPLY',
    subCode: 'PIPELINE_LEAKAGE',
    intent: 'infrastructure_repair',
    priority: 'high',
    workflow: ['Verify zone valve pressure', 'Dispatch municipal water repair crew', 'Test water pressure post-repair'],
    keywords: ['pipeline', 'leak', 'leakage', 'pipe', 'पाइपलाइन', 'रिसाव', 'फूटी', 'पानी बह']
  },
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'WATER_SUPPLY',
    subCode: 'WATER_CONTAMINATION',
    intent: 'health_hazard',
    priority: 'critical',
    isEmergency: true,
    workflow: ['Issue immediate boil-water advisory', 'Collect water quality sample within 4h', 'Isolate contaminated supply segment'],
    keywords: ['contaminated', 'dirty water', 'sewage mix', 'गंदा पानी', 'संदूषित', 'बदबूदार पानी']
  },
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'WATER_SUPPLY',
    subCode: 'WATER_DISRUPTION',
    intent: 'service_restoration',
    priority: 'high',
    workflow: ['Check pump-house schedule', 'Arrange interim water tanker if >24h', 'Restore supply line'],
    keywords: ['no water', 'water supply', 'jal', 'पेयजल', 'पानी नहीं', 'आपूर्ति बाधित']
  },
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'SEWER_DRAINAGE',
    subCode: 'SEWER_BLOCKAGE',
    intent: 'sanitation_repair',
    priority: 'high',
    workflow: ['Dispatch jetting/desilting unit', 'Clear manhole blockage', 'Sanitize overflow area'],
    keywords: ['sewer', 'drain', 'overflow', 'naali', 'सीवर', 'नाली', 'जलभराव']
  },
  {
    deptCode: 'ELECTRICITY_ENERGY',
    catCode: 'POWER_SUPPLY',
    subCode: 'TRANSFORMER_FAILURE',
    intent: 'emergency_outage',
    priority: 'critical',
    isEmergency: true,
    workflow: ['Isolate feeder immediately for safety', 'Dispatch DISCOM emergency line crew', 'Test load balance & replace transformer'],
    keywords: ['transformer', 'spark', 'fire', 'live wire', 'ट्रांसफार्मर', 'चिंगारी', 'तार टूटा']
  },
  {
    deptCode: 'ELECTRICITY_ENERGY',
    catCode: 'POWER_SUPPLY',
    subCode: 'POWER_OUTAGES',
    intent: 'service_restoration',
    priority: 'high',
    workflow: ['Inspect feeder outage log', 'Repair faulted line section', 'Confirm voltage restoration'],
    keywords: ['power cut', 'outage', 'electricity', 'bijli', 'बिजली', 'कटौती', 'लाइट']
  },
  {
    deptCode: 'ELECTRICITY_ENERGY',
    catCode: 'BILLING_CONNECTIONS',
    subCode: 'BILLING_DISPUTES',
    intent: 'billing_correction',
    priority: 'medium',
    workflow: ['Verify meter reading photograph', 'Audit billing ledger', 'Issue revised statement if mismatch confirmed'],
    keywords: ['bill', 'meter', 'overcharge', 'बिल', 'मीटर']
  },
  {
    deptCode: 'ROADS_INFRA',
    catCode: 'ROAD_CONDITION',
    subCode: 'POTHOLES',
    intent: 'road_repair',
    priority: 'high',
    workflow: ['Mark hazardous road stretch', 'Inspect stormwater drainage', 'Schedule permanent bituminous/concrete repair'],
    keywords: ['pothole', 'road', 'highway', 'accident', 'गड्ढे', 'सड़क', 'खराब सड़क']
  },
  {
    deptCode: 'MUNICIPAL_SERVICES',
    catCode: 'SANITATION_WASTE',
    subCode: 'GARBAGE_COLLECTION',
    intent: 'sanitation_service',
    priority: 'medium',
    workflow: ['Verify collection vehicle GPS log', 'Deploy backup sanitation van', 'Confirm ward pickup schedule'],
    keywords: ['garbage', 'waste', 'kachra', 'dustbin', 'कचरा', 'सफाई', 'गाड़ी']
  },
  {
    deptCode: 'HEALTH_MEDICAL',
    catCode: 'HOSPITAL_SERVICES',
    subCode: 'AMBULANCE_DELAYS',
    intent: 'medical_emergency',
    priority: 'critical',
    isEmergency: true,
    workflow: ['Alert 108 dispatch supervisor', 'Reroute nearest standby ambulance', 'Audit dispatch latency'],
    keywords: ['ambulance', '108', 'emergency', 'एम्बुलेंस', 'अस्पताल']
  },
  {
    deptCode: 'HEALTH_MEDICAL',
    catCode: 'HOSPITAL_SERVICES',
    subCode: 'MEDICINE_AVAILABILITY',
    intent: 'medical_supply',
    priority: 'high',
    workflow: ['Check district drug warehouse stock', 'Trigger emergency replenishment', 'Confirm patient dispensing'],
    keywords: ['medicine', 'doctor', 'hospital', 'insulin', 'दवा', 'डॉक्टर', 'चिकित्सा']
  },
  {
    deptCode: 'EDUCATION',
    catCode: 'SCHOOL_SERVICES',
    subCode: 'SCHOOL_INFRASTRUCTURE',
    intent: 'education_infra',
    priority: 'medium',
    workflow: ['District education officer inspection', 'Sanction repair / resource grant', 'Verify school compliance'],
    keywords: ['school', 'teacher', 'midday meal', 'scholarship', 'स्कूल', 'शिक्षक', 'छात्रवृत्ति']
  },
  {
    deptCode: 'AGRICULTURE',
    catCode: 'FARMER_SUPPORT',
    subCode: 'CROP_DAMAGE',
    intent: 'farmer_relief',
    priority: 'high',
    workflow: ['Assign Patwari / agriculture field survey', 'Verify crop loss assessment', 'Process relief / input disbursement'],
    keywords: ['crop', 'fertilizer', 'irrigation', 'seed', 'फसल', 'खाद', 'सिंचाई', 'बीज']
  },
  {
    deptCode: 'PDS',
    catCode: 'RATION_SERVICES',
    subCode: 'RATION_DISTRIBUTION',
    intent: 'welfare_distribution',
    priority: 'high',
    workflow: ['Audit PoS stock transactions at Fair Price Shop', 'Inspect food grain quality', 'Ensure beneficiary entitlement delivery'],
    keywords: ['ration', 'pds', 'fair price', 'राशन', 'कोटा', 'दुकान']
  },
  {
    deptCode: 'REVENUE_LAND',
    catCode: 'LAND_RECORDS',
    subCode: 'MUTATION_DELAYS',
    intent: 'administrative_delay',
    priority: 'medium',
    workflow: ['Check Tehsil e-revenue docket', 'Notify Tehsildar for hearing schedule', 'Update Bhulekh record'],
    keywords: ['land', 'mutation', 'khasra', 'registry', 'जमीन', 'खसरा', 'नामांतरण', 'रजिस्ट्री']
  },
  {
    deptCode: 'PUBLIC_SAFETY_TRANSPORT',
    catCode: 'TRANSPORT_SAFETY',
    subCode: 'TRAFFIC_SIGNALS',
    intent: 'public_safety',
    priority: 'high',
    isEmergency: true,
    workflow: ['Deploy traffic marshal to junction', 'Repair signal controller / lighting', 'Verify night visibility'],
    keywords: ['traffic signal', 'bus', 'transport', 'police', 'safety', 'ट्रैफिक', 'बस', 'सिग्नल', 'पुलिस']
  },
  {
    deptCode: 'CORRUPTION_MISCONDUCT',
    catCode: 'VIGILANCE_ETHICS',
    subCode: 'BRIBERY_MISCONDUCT',
    intent: 'vigilance_inquiry',
    priority: 'critical',
    workflow: ['Preserve evidence securely under restricted access', 'Assign independent vigilance officer', 'Conduct confidential inquiry'],
    keywords: ['bribe', 'corruption', 'misconduct', 'harassment', 'रिश्वत', 'भ्रष्टाचार']
  },
  {
    deptCode: 'GOV_SCHEMES',
    catCode: 'WELFARE_SCHEMES',
    subCode: 'PENSION_DELAYS',
    intent: 'benefit_disbursement',
    priority: 'medium',
    workflow: ['Verify Aadhaar/DBT bank seeding', 'Check sanctioning authority queue', 'Release pending installment'],
    keywords: ['pension', 'scheme', 'yojana', 'पेंशन', 'योजना', 'लाभ']
  }
];

export function detectLanguage(text) {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const hasLatin = /[a-zA-Z]/.test(text);
  if (hasDevanagari && hasLatin) return 'hinglish';
  if (hasDevanagari) return 'hi';
  return 'en';
}

export function analyzeSentiment(text) {
  const lower = text.toLowerCase();
  const urgentWords = ['emergency', 'danger', 'fire', 'accident', 'death', 'critical', 'spark', 'contaminated', 'आग', 'दुर्घटना', 'खतरा', 'तुरंत'];
  const distressedWords = ['days', 'weeks', 'months', 'nobody', 'ignored', 'suffering', 'broken', 'delay', 'bribe', 'परेशान', 'नहीं', 'बंद', 'खराब'];

  if (urgentWords.some((w) => lower.includes(w))) return 'urgent';
  if (distressedWords.filter((w) => lower.includes(w)).length >= 2) return 'distressed';
  if (distressedWords.some((w) => lower.includes(w))) return 'frustrated';
  return 'neutral';
}

function summarizeText(title, description) {
  const cleanDesc = (description || '').replace(/\s+/g, ' ').trim();
  const firstSentence = cleanDesc.split(/[.।!?]/)[0]?.trim() || cleanDesc;
  const combined = title ? `${title.trim()}: ${firstSentence}` : firstSentence;
  return combined.length > 160 ? `${combined.slice(0, 157)}...` : combined;
}

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function cosineSimilarity(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  const freqA = new Map();
  const freqB = new Map();
  for (const t of tokensA) freqA.set(t, (freqA.get(t) || 0) + 1);
  for (const t of tokensB) freqB.set(t, (freqB.get(t) || 0) + 1);

  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of freqA) {
    magA += v * v;
    if (freqB.has(k)) dot += v * freqB.get(k);
  }
  for (const v of freqB.values()) magB += v * v;
  if (!magA || !magB) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function classifyComplaint({ title = '', description = '', district = '' }) {
  const cacheKey = `${title.trim().toLowerCase()}|${description.trim().toLowerCase()}|${district.trim().toLowerCase()}`;
  const cached = AI_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < AI_CACHE_TTL_MS) {
    return { ...cached.result, cacheHit: true };
  }

  try {
    const db = getDb();
    const fullText = `${title} ${description}`.trim();
    const normalized = fullText.toLowerCase();
    const language = detectLanguage(fullText);
    const sentiment = analyzeSentiment(fullText);
    const summary = summarizeText(title, description);

    let extractedDistrict = district;
    if (!extractedDistrict) {
      extractedDistrict = MP_DISTRICTS.find((d) => normalized.includes(d.toLowerCase())) || 'Bhopal';
    }

    let bestRule = KEYWORD_RULES[0];
    let bestScore = 0;
    let matchedKeywords = [];

    for (const rule of KEYWORD_RULES) {
      const hits = rule.keywords.filter((kw) => normalized.includes(kw.toLowerCase()));
      if (hits.length > bestScore) {
        bestScore = hits.length;
        bestRule = rule;
        matchedKeywords = hits;
      }
    }

    const dept = db.prepare('SELECT id, name_en, name_hi FROM departments WHERE code = ?').get(bestRule.deptCode);
    const cat = db
      .prepare('SELECT id, name_en, name_hi, is_emergency, emergency_guidance_en, emergency_guidance_hi FROM categories WHERE code = ?')
      .get(bestRule.catCode);
    const sub = db.prepare('SELECT id, name_en, name_hi, is_emergency FROM subcategories WHERE code = ?').get(bestRule.subCode);

    const confidence = bestScore === 0 ? 0.42 : Math.min(0.96, 0.58 + bestScore * 0.12);
    const needsHumanReview = confidence < 0.65;

    const inputTokens = tokenize(fullText);
    const existing = db
      .prepare('SELECT id, reference_number, title, description, district, status FROM complaints ORDER BY id DESC LIMIT 100')
      .all();
    const similarComplaints = existing
      .map((c) => {
        const score = cosineSimilarity(inputTokens, tokenize(`${c.title} ${c.description}`));
        return {
          id: c.id,
          referenceNumber: c.reference_number,
          title: c.title,
          district: c.district,
          status: c.status,
          similarityScore: Number(score.toFixed(3))
        };
      })
      .filter((c) => c.similarityScore >= 0.25)
      .sort((a, b) => b.similarityScore - a.similarityScore)
      .slice(0, 3);

    const topSimilarity = similarComplaints.length > 0 ? similarComplaints[0].similarityScore : 0;
    const potentialRecurringIssue = similarComplaints.length >= 2 || topSimilarity >= 0.55;

    const cluster = db
      .prepare('SELECT id, cluster_code, title_en, verification_status FROM root_cause_clusters WHERE district = ? AND department_id = ? LIMIT 1')
      .get(extractedDistrict, dept?.id || 0);

    const isEmergency = Boolean(bestRule.isEmergency || cat?.is_emergency || sub?.is_emergency || sentiment === 'urgent');

    const result = {
      modelVersion: MODEL_VERSION,
      fallbackUsed: false,
      language,
      sentiment,
      summary,
      suggestedWorkflow: bestScore > 0 ? bestRule.workflow : ['Verify complaint details', 'Route to concerned district nodal officer', 'Schedule citizen update'],
      predictedDepartment: dept ? { id: dept.id, name_en: dept.name_en, name_hi: dept.name_hi } : null,
      predictedCategory: cat ? { id: cat.id, name_en: cat.name_en, name_hi: cat.name_hi } : null,
      predictedSubcategory: sub ? { id: sub.id, name_en: sub.name_en, name_hi: sub.name_hi } : null,
      intent: bestScore > 0 ? bestRule.intent : 'general_grievance',
      keywords: matchedKeywords.length ? matchedKeywords : inputTokens.slice(0, 5),
      similarComplaints,
      similarityScore: topSimilarity,
      confidence: Number(confidence.toFixed(2)),
      needsHumanReview,
      suggestedPriority: bestScore > 0 ? bestRule.priority : sentiment === 'urgent' ? 'high' : 'medium',
      geographicCluster: `${extractedDistrict} (${dept?.name_en || 'General'})`,
      potentialRecurringIssue,
      rootCauseCluster: cluster || null,
      isEmergency,
      emergencyGuidance: isEmergency
        ? {
            en: cat?.emergency_guidance_en || 'If this is an immediate life-safety hazard, please call 112 (Emergency) immediately.',
            hi: cat?.emergency_guidance_hi || 'यदि यह तत्काल जीवन-सुरक्षा खतरा है, तो कृपया तुरंत 112 पर कॉल करें।'
          }
        : null,
      explainableReason:
        bestScore > 0
          ? `Matched ${bestScore} domain keyword(s): ${matchedKeywords.join(', ')} (${language.toUpperCase()}, sentiment: ${sentiment}).`
          : `Low keyword overlap; routed with fallback confidence (${confidence.toFixed(2)}) for human review.`
    };

    if (AI_CACHE.size >= AI_CACHE_MAX) {
      const firstKey = AI_CACHE.keys().next().value;
      AI_CACHE.delete(firstKey);
    }
    AI_CACHE.set(cacheKey, { ts: Date.now(), result });
    return result;
  } catch (err) {
    // Graceful fallback: never block or reject legitimate citizen complaints if AI engine fails
    return {
      modelVersion: `${MODEL_VERSION}-fallback`,
      fallbackUsed: true,
      language: 'en',
      sentiment: 'neutral',
      summary: summarizeText(title, description),
      suggestedWorkflow: ['Manual officer intake review', 'Assign department nodal officer'],
      predictedDepartment: null,
      predictedCategory: null,
      predictedSubcategory: null,
      intent: 'manual_triage',
      keywords: [],
      similarComplaints: [],
      similarityScore: 0,
      confidence: 0.25,
      needsHumanReview: true,
      suggestedPriority: 'medium',
      geographicCluster: district || 'Bhopal',
      potentialRecurringIssue: false,
      rootCauseCluster: null,
      isEmergency: false,
      emergencyGuidance: null,
      explainableReason: `AI fallback mode active (${err.message}); queued safely for officer review.`
    };
  }
}
