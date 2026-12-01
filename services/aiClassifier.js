import { getDb } from '../db/database.js';
import { MP_DISTRICTS } from '../db/seed.js';

const MODEL_VERSION = 'mp-nlp-v2.1-hierarchical';

const KEYWORD_RULES = [
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'WATER_SUPPLY',
    subCode: 'PIPELINE_LEAKAGE',
    intent: 'infrastructure_repair',
    priority: 'high',
    keywords: ['pipeline', 'leak', 'leakage', 'pipe', 'पाइपलाइन', 'रिसाव', 'फूटी', 'पानी बह']
  },
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'WATER_SUPPLY',
    subCode: 'WATER_CONTAMINATION',
    intent: 'health_hazard',
    priority: 'critical',
    isEmergency: true,
    keywords: ['contaminated', 'dirty water', 'sewage mix', 'गंदा पानी', 'संदूषित', 'बदबूदार पानी']
  },
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'WATER_SUPPLY',
    subCode: 'WATER_DISRUPTION',
    intent: 'service_restoration',
    priority: 'high',
    keywords: ['no water', 'water supply', 'jal', 'पेयजल', 'पानी नहीं', 'आपूर्ति बाधित']
  },
  {
    deptCode: 'WATER_SANITATION',
    catCode: 'SEWER_DRAINAGE',
    subCode: 'SEWER_BLOCKAGE',
    intent: 'sanitation_repair',
    priority: 'high',
    keywords: ['sewer', 'drain', 'overflow', 'naali', 'सीवर', 'नाली', 'जलभराव']
  },
  {
    deptCode: 'ELECTRICITY_ENERGY',
    catCode: 'POWER_SUPPLY',
    subCode: 'TRANSFORMER_FAILURE',
    intent: 'emergency_outage',
    priority: 'critical',
    isEmergency: true,
    keywords: ['transformer', 'spark', 'fire', 'live wire', 'ट्रांसफार्मर', 'चिंगारी', 'तार टूटा']
  },
  {
    deptCode: 'ELECTRICITY_ENERGY',
    catCode: 'POWER_SUPPLY',
    subCode: 'POWER_OUTAGES',
    intent: 'service_restoration',
    priority: 'high',
    keywords: ['power cut', 'outage', 'electricity', 'bijli', 'बिजली', 'कटौती', 'लाइट']
  },
  {
    deptCode: 'ELECTRICITY_ENERGY',
    catCode: 'BILLING_CONNECTIONS',
    subCode: 'BILLING_DISPUTES',
    intent: 'billing_correction',
    priority: 'medium',
    keywords: ['bill', 'meter', 'overcharge', 'बिल', 'मीटर']
  },
  {
    deptCode: 'ROADS_INFRA',
    catCode: 'ROAD_CONDITION',
    subCode: 'POTHOLES',
    intent: 'road_repair',
    priority: 'high',
    keywords: ['pothole', 'road', 'highway', 'accident', 'गड्ढे', 'सड़क', 'खराब सड़क']
  },
  {
    deptCode: 'MUNICIPAL_SERVICES',
    catCode: 'SANITATION_WASTE',
    subCode: 'GARBAGE_COLLECTION',
    intent: 'sanitation_service',
    priority: 'medium',
    keywords: ['garbage', 'waste', 'kachra', 'dustbin', 'कचरा', 'सफाई', 'गाड़ी']
  },
  {
    deptCode: 'HEALTH_MEDICAL',
    catCode: 'HOSPITAL_SERVICES',
    subCode: 'AMBULANCE_DELAYS',
    intent: 'medical_emergency',
    priority: 'critical',
    isEmergency: true,
    keywords: ['ambulance', '108', 'emergency', 'एम्बुलेंस', 'अस्पताल']
  },
  {
    deptCode: 'HEALTH_MEDICAL',
    catCode: 'HOSPITAL_SERVICES',
    subCode: 'MEDICINE_AVAILABILITY',
    intent: 'medical_supply',
    priority: 'high',
    keywords: ['medicine', 'doctor', 'hospital', 'insulin', 'दवा', 'डॉक्टर', 'चिकित्सा']
  },
  {
    deptCode: 'EDUCATION',
    catCode: 'SCHOOL_SERVICES',
    subCode: 'SCHOOL_INFRASTRUCTURE',
    intent: 'education_infra',
    priority: 'medium',
    keywords: ['school', 'teacher', 'midday meal', 'scholarship', 'स्कूल', 'शिक्षक', 'छात्रवृत्ति']
  },
  {
    deptCode: 'AGRICULTURE',
    catCode: 'FARMER_SUPPORT',
    subCode: 'CROP_DAMAGE',
    intent: 'farmer_relief',
    priority: 'high',
    keywords: ['crop', 'fertilizer', 'irrigation', 'seed', 'फसल', 'खाद', 'सिंचाई', 'बीज']
  },
  {
    deptCode: 'PDS',
    catCode: 'RATION_SERVICES',
    subCode: 'RATION_DISTRIBUTION',
    intent: 'welfare_distribution',
    priority: 'high',
    keywords: ['ration', 'pds', 'fair price', 'राशन', 'कोटा', 'दुकान']
  },
  {
    deptCode: 'REVENUE_LAND',
    catCode: 'LAND_RECORDS',
    subCode: 'MUTATION_DELAYS',
    intent: 'administrative_delay',
    priority: 'medium',
    keywords: ['land', 'mutation', 'khasra', 'registry', 'जमीन', 'खसरा', 'नामांतरण', 'रजिस्ट्री']
  },
  {
    deptCode: 'PUBLIC_SAFETY_TRANSPORT',
    catCode: 'TRANSPORT_SAFETY',
    subCode: 'TRAFFIC_SIGNALS',
    intent: 'public_safety',
    priority: 'high',
    isEmergency: true,
    keywords: ['traffic signal', 'bus', 'transport', 'ट्रैफिक', 'बस', 'सिग्नल']
  },
  {
    deptCode: 'GOV_SCHEMES',
    catCode: 'WELFARE_SCHEMES',
    subCode: 'PENSION_DELAYS',
    intent: 'benefit_disbursement',
    priority: 'medium',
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
  const db = getDb();
  const fullText = `${title} ${description}`.trim();
  const normalized = fullText.toLowerCase();
  const language = detectLanguage(fullText);

  // Entity extraction: district
  let extractedDistrict = district;
  if (!extractedDistrict) {
    extractedDistrict = MP_DISTRICTS.find((d) => normalized.includes(d.toLowerCase())) || 'Bhopal';
  }

  // Hierarchical rule scoring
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

  // Lookup hierarchy names from DB
  const dept = db.prepare('SELECT id, name_en, name_hi FROM departments WHERE code = ?').get(bestRule.deptCode);
  const cat = db.prepare('SELECT id, name_en, name_hi, is_emergency, emergency_guidance_en, emergency_guidance_hi FROM categories WHERE code = ?').get(bestRule.catCode);
  const sub = db.prepare('SELECT id, name_en, name_hi, is_emergency FROM subcategories WHERE code = ?').get(bestRule.subCode);

  const confidence = bestScore === 0 ? 0.42 : Math.min(0.96, 0.58 + bestScore * 0.12);
  const needsHumanReview = confidence < 0.65;

  // Semantic similarity & near-duplicate detection
  const inputTokens = tokenize(fullText);
  const existing = db.prepare('SELECT id, reference_number, title, description, district, status FROM complaints ORDER BY id DESC LIMIT 100').all();
  const similarComplaints = existing
    .map((c) => {
      const score = cosineSimilarity(inputTokens, tokenize(`${c.title} ${c.description}`));
      return { id: c.id, referenceNumber: c.reference_number, title: c.title, district: c.district, status: c.status, similarityScore: Number(score.toFixed(3)) };
    })
    .filter((c) => c.similarityScore >= 0.25)
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, 3);

  const topSimilarity = similarComplaints.length > 0 ? similarComplaints[0].similarityScore : 0;
  const potentialRecurringIssue = similarComplaints.length >= 2 || topSimilarity >= 0.55;

  // Check matching root-cause cluster
  const cluster = db.prepare(
    'SELECT id, cluster_code, title_en, verification_status FROM root_cause_clusters WHERE district = ? AND department_id = ? LIMIT 1'
  ).get(extractedDistrict, dept?.id || 0);

  const isEmergency = Boolean(bestRule.isEmergency || cat?.is_emergency || sub?.is_emergency);

  return {
    modelVersion: MODEL_VERSION,
    language,
    predictedDepartment: dept ? { id: dept.id, name_en: dept.name_en, name_hi: dept.name_hi } : null,
    predictedCategory: cat ? { id: cat.id, name_en: cat.name_en, name_hi: cat.name_hi } : null,
    predictedSubcategory: sub ? { id: sub.id, name_en: sub.name_en, name_hi: sub.name_hi } : null,
    intent: bestScore > 0 ? bestRule.intent : 'general_grievance',
    keywords: matchedKeywords.length ? matchedKeywords : inputTokens.slice(0, 5),
    similarComplaints,
    similarityScore: topSimilarity,
    confidence: Number(confidence.toFixed(2)),
    needsHumanReview,
    suggestedPriority: bestScore > 0 ? bestRule.priority : 'medium',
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
        ? `Matched ${bestScore} domain keyword(s): ${matchedKeywords.join(', ')} (${language.toUpperCase()} detected).`
        : `Low keyword overlap; routed with fallback confidence (${confidence.toFixed(2)}) for human review.`
  };
}
