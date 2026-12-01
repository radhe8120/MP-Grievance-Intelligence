import bcrypt from 'bcryptjs';
import { getDb } from './database.js';

export const MP_DISTRICTS = [
  'Bhopal', 'Indore', 'Gwalior', 'Jabalpur', 'Ujjain', 'Sagar', 'Rewa',
  'Satna', 'Dewas', 'Ratlam', 'Chhindwara', 'Khandwa', 'Katni', 'Singrauli',
  'Vidisha', 'Sehore', 'Morena', 'Bhind', 'Guna', 'Shivpuri', 'Damoh',
  'Chhatarpur', 'Mandsaur', 'Neemuch', 'Hoshangabad', 'Betul', 'Balaghat', 'Seoni'
];

export const TAXONOMY = [
  {
    code: 'WATER_SANITATION',
    name_en: 'Water and Sanitation',
    name_hi: 'जल एवं स्वच्छता',
    sla_hours: 48,
    categories: [
      {
        code: 'WATER_SUPPLY',
        name_en: 'Water Supply & Quality',
        name_hi: 'पेयजल आपूर्ति एवं गुणवत्ता',
        is_emergency: 0,
        subcategories: [
          { code: 'WATER_DISRUPTION', name_en: 'Water supply disruption', name_hi: 'पेयजल आपूर्ति बाधित' },
          { code: 'WATER_QUALITY', name_en: 'Drinking water quality', name_hi: 'पेयजल की गुणवत्ता' },
          { code: 'PIPELINE_LEAKAGE', name_en: 'Pipeline leakage', name_hi: 'पाइपलाइन रिसाव' },
          { code: 'WATER_CONTAMINATION', name_en: 'Water contamination', name_hi: 'जल संदूषण', is_emergency: 1 }
        ]
      },
      {
        code: 'SEWER_DRAINAGE',
        name_en: 'Sewerage & Drainage',
        name_hi: 'सीवर एवं जल निकासी',
        is_emergency: 0,
        subcategories: [
          { code: 'SEWER_BLOCKAGE', name_en: 'Sewer blockage', name_hi: 'सीवर जाम' },
          { code: 'DRAINAGE_PROBLEMS', name_en: 'Drainage problems', name_hi: 'जल निकासी समस्या' },
          { code: 'PUBLIC_TOILET', name_en: 'Public toilet maintenance', name_hi: 'सार्वजनिक शौचालय रखरखाव' }
        ]
      }
    ]
  },
  {
    code: 'ELECTRICITY_ENERGY',
    name_en: 'Electricity and Energy',
    name_hi: 'विद्युत एवं ऊर्जा',
    sla_hours: 24,
    categories: [
      {
        code: 'POWER_SUPPLY',
        name_en: 'Power Supply & Infrastructure',
        name_hi: 'विद्युत आपूर्ति एवं बुनियादी ढांचा',
        is_emergency: 1,
        emergency_guidance_en: 'For live wire hazards or transformer fires, stay 10m away and call MP Power Emergency Helpline 1912 immediately.',
        emergency_guidance_hi: 'टूटे बिजली के तार या ट्रांसफार्मर में आग लगने पर 10 मीटर दूर रहें और तुरंत 1912 पर कॉल करें।',
        subcategories: [
          { code: 'POWER_OUTAGES', name_en: 'Power outages', name_hi: 'बिजली कटौती' },
          { code: 'TRANSFORMER_FAILURE', name_en: 'Transformer failure', name_hi: 'ट्रांसफार्मर खराबी', is_emergency: 1 },
          { code: 'VOLTAGE_FLUCTUATION', name_en: 'Voltage fluctuations', name_hi: 'वोल्टेज में उतार-चढ़ाव' },
          { code: 'STREETLIGHT_FAILURE', name_en: 'Streetlight failures', name_hi: 'स्ट्रीटलाइट खराबी' }
        ]
      },
      {
        code: 'BILLING_CONNECTIONS',
        name_en: 'Billing & Connections',
        name_hi: 'बिलिंग एवं कनेक्शन',
        is_emergency: 0,
        subcategories: [
          { code: 'BILLING_DISPUTES', name_en: 'Electricity billing disputes', name_hi: 'बिजली बिल विवाद' },
          { code: 'ILLEGAL_CONNECTIONS', name_en: 'Illegal power connections', name_hi: 'अवैध बिजली कनेक्शन' }
        ]
      }
    ]
  },
  {
    code: 'ROADS_INFRA',
    name_en: 'Roads and Infrastructure',
    name_hi: 'सड़क एवं अधोसंरचना',
    sla_hours: 96,
    categories: [
      {
        code: 'ROAD_CONDITION',
        name_en: 'Road & Bridge Maintenance',
        name_hi: 'सड़क एवं पुल रखरखाव',
        is_emergency: 0,
        subcategories: [
          { code: 'ROAD_DAMAGE', name_en: 'Road damage', name_hi: 'सड़क क्षति' },
          { code: 'POTHOLES', name_en: 'Potholes', name_hi: 'सड़क पर गड्ढे' },
          { code: 'BRIDGE_MAINTENANCE', name_en: 'Bridge maintenance', name_hi: 'पुल मरम्मत', is_emergency: 1 },
          { code: 'ROAD_CONSTRUCTION_DELAY', name_en: 'Road construction delays', name_hi: 'सड़क निर्माण में देरी' },
          { code: 'PUBLIC_INFRA_DAMAGE', name_en: 'Public infrastructure damage', name_hi: 'सार्वजनिक संपत्ति क्षति' },
          { code: 'FOOTPATH_ENCROACHMENT', name_en: 'Footpath encroachment', name_hi: 'फुटपाथ अतिक्रमण' }
        ]
      }
    ]
  },
  {
    code: 'MUNICIPAL_SERVICES',
    name_en: 'Municipal Services',
    name_hi: 'नगर निगम सेवाएं',
    sla_hours: 48,
    categories: [
      {
        code: 'SANITATION_WASTE',
        name_en: 'Waste & Cleanliness',
        name_hi: 'कचरा प्रबंधन एवं स्वच्छता',
        is_emergency: 0,
        subcategories: [
          { code: 'GARBAGE_COLLECTION', name_en: 'Garbage collection', name_hi: 'कचरा संग्रहण' },
          { code: 'WASTE_MANAGEMENT', name_en: 'Waste management', name_hi: 'अपशिष्ट प्रबंधन' },
          { code: 'PUBLIC_CLEANLINESS', name_en: 'Public cleanliness', name_hi: 'सार्वजनिक स्वच्छता' },
          { code: 'ILLEGAL_DUMPING', name_en: 'Illegal dumping', name_hi: 'अवैध कचरा डंपिंग' },
          { code: 'STRAY_ANIMALS', name_en: 'Stray animal management', name_hi: 'आवारा पशु प्रबंधन' },
          { code: 'PARK_MAINTENANCE', name_en: 'Public park maintenance', name_hi: 'सार्वजनिक पार्क रखरखाव' }
        ]
      }
    ]
  },
  {
    code: 'HEALTH_MEDICAL',
    name_en: 'Health and Medical Services',
    name_hi: 'स्वास्थ्य एवं चिकित्सा सेवाएं',
    sla_hours: 24,
    categories: [
      {
        code: 'HOSPITAL_SERVICES',
        name_en: 'Hospital & Emergency Care',
        name_hi: 'अस्पताल एवं आपातकालीन सेवाएं',
        is_emergency: 1,
        emergency_guidance_en: 'For life-threatening medical emergencies, call 108 Ambulance or 104 Health Helpline immediately.',
        emergency_guidance_hi: 'गंभीर चिकित्सा आपात स्थिति में तुरंत 108 एम्बुलेंस या 104 स्वास्थ्य हेल्पलाइन पर कॉल करें।',
        subcategories: [
          { code: 'HOSPITAL_FACILITIES', name_en: 'Government hospital facilities', name_hi: 'सरकारी अस्पताल सुविधाएं' },
          { code: 'MEDICINE_AVAILABILITY', name_en: 'Medicine availability', name_hi: 'दवाओं की उपलब्धता' },
          { code: 'HOSPITAL_CLEANLINESS', name_en: 'Hospital cleanliness', name_hi: 'अस्पताल स्वच्छता' },
          { code: 'AMBULANCE_DELAYS', name_en: 'Ambulance service delays', name_hi: 'एम्बुलेंस सेवा में देरी', is_emergency: 1 },
          { code: 'PUBLIC_HEALTH_INFRA', name_en: 'Public health infrastructure', name_hi: 'लोक स्वास्थ्य बुनियादी ढांचा' }
        ]
      }
    ]
  },
  {
    code: 'EDUCATION',
    name_en: 'Education',
    name_hi: 'शिक्षा विभाग',
    sla_hours: 72,
    categories: [
      {
        code: 'SCHOOL_SERVICES',
        name_en: 'Schools & Scholarships',
        name_hi: 'विद्यालय एवं छात्रवृत्ति',
        is_emergency: 0,
        subcategories: [
          { code: 'SCHOOL_INFRASTRUCTURE', name_en: 'Government school infrastructure', name_hi: 'सरकारी स्कूल भवन एवं सुविधाएं' },
          { code: 'TEACHER_AVAILABILITY', name_en: 'Teacher availability', name_hi: 'शिक्षक उपलब्धता' },
          { code: 'MIDDAY_MEAL', name_en: 'Midday meal quality', name_hi: 'मध्याह्न भोजन गुणवत्ता' },
          { code: 'SCHOOL_SANITATION', name_en: 'School sanitation', name_hi: 'स्कूल स्वच्छता' },
          { code: 'SCHOLARSHIP_ISSUES', name_en: 'Scholarship-related issues', name_hi: 'छात्रवृत्ति संबंधी समस्याएं' }
        ]
      }
    ]
  },
  {
    code: 'AGRICULTURE',
    name_en: 'Agriculture',
    name_hi: 'कृषि विभाग',
    sla_hours: 72,
    categories: [
      {
        code: 'FARMER_SUPPORT',
        name_en: 'Crop, Irrigation & Inputs',
        name_hi: 'फसल, सिंचाई एवं कृषि सामग्री',
        is_emergency: 0,
        subcategories: [
          { code: 'CROP_DAMAGE', name_en: 'Crop damage', name_hi: 'फसल क्षति' },
          { code: 'IRRIGATION_PROBLEMS', name_en: 'Irrigation problems', name_hi: 'सिंचाई समस्याएं' },
          { code: 'FERTILIZER_AVAILABILITY', name_en: 'Fertilizer availability', name_hi: 'उर्वरक उपलब्धता' },
          { code: 'SEED_DISTRIBUTION', name_en: 'Seed distribution', name_hi: 'बीज वितरण' },
          { code: 'AGRI_ELECTRICITY', name_en: 'Agricultural electricity supply', name_hi: 'कृषि विद्युत आपूर्ति' },
          { code: 'AGRI_SCHEME_ISSUES', name_en: 'Government agriculture scheme issues', name_hi: 'कृषि योजना संबंधी समस्याएं' }
        ]
      }
    ]
  },
  {
    code: 'PDS',
    name_en: 'Public Distribution System',
    name_hi: 'सार्वजनिक वितरण प्रणाली (PDS)',
    sla_hours: 48,
    categories: [
      {
        code: 'RATION_SERVICES',
        name_en: 'Ration & Fair Price Shops',
        name_hi: 'राशन एवं उचित मूल्य दुकान',
        is_emergency: 0,
        subcategories: [
          { code: 'RATION_DISTRIBUTION', name_en: 'Ration distribution', name_hi: 'राशन वितरण' },
          { code: 'RATION_CARD', name_en: 'Ration card issues', name_hi: 'राशन कार्ड समस्याएं' },
          { code: 'FAIR_PRICE_SHOP', name_en: 'Fair price shop complaints', name_hi: 'उचित मूल्य दुकान शिकायत' },
          { code: 'FOOD_QUALITY', name_en: 'Food quality', name_hi: 'खाद्यान्न गुणवत्ता' },
          { code: 'BENEFICIARY_ELIGIBILITY', name_en: 'Beneficiary eligibility disputes', name_hi: 'पात्रता संबंधी विवाद' }
        ]
      }
    ]
  },
  {
    code: 'REVENUE_LAND',
    name_en: 'Revenue and Land Administration',
    name_hi: 'राजस्व एवं भूमि प्रशासन',
    sla_hours: 120,
    categories: [
      {
        code: 'LAND_RECORDS',
        name_en: 'Land Records & Registry',
        name_hi: 'भू-अभिलेख एवं पंजीयन',
        is_emergency: 0,
        subcategories: [
          { code: 'LAND_RECORD_CORRECTION', name_en: 'Land record corrections', name_hi: 'खसरा/भू-अभिलेख सुधार' },
          { code: 'MUTATION_DELAYS', name_en: 'Mutation delays', name_hi: 'नामांतरण में देरी' },
          { code: 'PROPERTY_DISPUTES', name_en: 'Property disputes', name_hi: 'संपत्ति विवाद' },
          { code: 'REGISTRY_DELAYS', name_en: 'Registry-related service delays', name_hi: 'रजिस्ट्री सेवा में देरी' },
          { code: 'REVENUE_OFFICE_ISSUES', name_en: 'Revenue office service issues', name_hi: 'राजस्व कार्यालय सेवा समस्या' }
        ]
      }
    ]
  },
  {
    code: 'PUBLIC_SAFETY_TRANSPORT',
    name_en: 'Public Safety and Transport',
    name_hi: 'लोक सुरक्षा एवं परिवहन',
    sla_hours: 48,
    categories: [
      {
        code: 'TRANSPORT_SAFETY',
        name_en: 'Traffic & Public Transport',
        name_hi: 'यातायात एवं लोक परिवहन',
        is_emergency: 1,
        emergency_guidance_en: 'For road accidents or immediate public safety threats, dial 112 (Emergency) or 100 (Police).',
        emergency_guidance_hi: 'सड़क दुर्घटना या तत्काल सुरक्षा खतरे के लिए 112 या 100 डायल करें।',
        subcategories: [
          { code: 'TRAFFIC_SIGNALS', name_en: 'Damaged traffic signals', name_hi: 'खराब ट्रैफिक सिग्नल', is_emergency: 1 },
          { code: 'PUBLIC_TRANSPORT', name_en: 'Public transport issues', name_hi: 'लोक परिवहन समस्याएं' },
          { code: 'ROAD_SAFETY_INFRA', name_en: 'Road safety infrastructure', name_hi: 'सड़क सुरक्षा ढांचा' },
          { code: 'BUS_SERVICE', name_en: 'Bus service complaints', name_hi: 'बस सेवा शिकायतें' },
          { code: 'PUBLIC_LIGHTING_SAFETY', name_en: 'Public lighting and safety infrastructure', name_hi: 'सार्वजनिक प्रकाश एवं सुरक्षा' }
        ]
      }
    ]
  },
  {
    code: 'GOV_SCHEMES',
    name_en: 'Government Schemes',
    name_hi: 'शासकीय योजनाएं',
    sla_hours: 96,
    categories: [
      {
        code: 'WELFARE_SCHEMES',
        name_en: 'Pensions, Benefits & Processing',
        name_hi: 'पेंशन एवं कल्याणकारी योजनाएं',
        is_emergency: 0,
        subcategories: [
          { code: 'PENSION_DELAYS', name_en: 'Pension delays', name_hi: 'पेंशन भुगतान में देरी' },
          { code: 'SCHOLARSHIP_DELAYS', name_en: 'Scholarship delays', name_hi: 'छात्रवृत्ति में देरी' },
          { code: 'BENEFIT_DISTRIBUTION', name_en: 'Benefit distribution', name_hi: 'लाभ वितरण समस्या' },
          { code: 'APPLICATION_DELAYS', name_en: 'Application processing delays', name_hi: 'आवेदन प्रक्रिया में देरी' },
          { code: 'ELIGIBILITY_DOCS', name_en: 'Eligibility and documentation issues', name_hi: 'पात्रता एवं दस्तावेज़ समस्या' }
        ]
      }
    ]
  },
  {
    code: 'CORRUPTION_MISCONDUCT',
    name_en: 'Corruption and Misconduct',
    name_hi: 'भ्रष्टाचार एवं कदाचार निवारण',
    sla_hours: 48,
    categories: [
      {
        code: 'VIGILANCE_ETHICS',
        name_en: 'Bribery, Misconduct & Vigilance',
        name_hi: 'रिश्वतखोरी एवं सतर्कता शिकायत',
        is_emergency: 0,
        subcategories: [
          { code: 'BRIBERY_MISCONDUCT', name_en: 'Bribery or illegal demand', name_hi: 'रिश्वत या अवैध मांग' },
          { code: 'STAFF_MISBEHAVIOR', name_en: 'Official misconduct / negligence', name_hi: 'अधिकारी कदाचार / लापरवाही' }
        ]
      }
    ]
  },
  {
    code: 'OTHER_GOV_SERVICES',
    name_en: 'Other Government Services',
    name_hi: 'अन्य शासकीय सेवाएं',
    sla_hours: 72,
    categories: [
      {
        code: 'GENERAL_SERVICES',
        name_en: 'Certificates & Citizen Services',
        name_hi: 'प्रमाण पत्र एवं नागरिक सेवाएं',
        is_emergency: 0,
        subcategories: [
          { code: 'CERTIFICATE_DELAY', name_en: 'Certificate / document issuance delay', name_hi: 'प्रमाण पत्र जारी करने में देरी' },
          { code: 'OTHER_GRIEVANCE', name_en: 'Other public service grievance', name_hi: 'अन्य लोक सेवा शिकायत' }
        ]
      }
    ]
  }
];

export function seedDatabase() {
  const db = getDb();

  // 1. Seed Users if empty
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, phone, password_hash, role, district) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertUser.run('Aarav Sharma (Citizen)', 'citizen@mp.gov.in', '9826000001', bcrypt.hashSync('Citizen@123', 10), 'citizen', 'Bhopal');
    insertUser.run('Priya Verma (Officer)', 'officer@mp.gov.in', '9826000002', bcrypt.hashSync('Officer@123', 10), 'officer', 'Bhopal');
    insertUser.run('Dr. Rajesh Kulkarni (Admin)', 'admin@mp.gov.in', '9826000003', bcrypt.hashSync('Admin@123', 10), 'admin', 'Bhopal');
  }

  // 2. Seed Departments, Categories, Subcategories idempotently
  const insDept = db.prepare('INSERT OR IGNORE INTO departments (code, name_en, name_hi, sla_hours) VALUES (?, ?, ?, ?)');
  const getDept = db.prepare('SELECT id FROM departments WHERE code = ?');
  const insCat = db.prepare(
    'INSERT OR IGNORE INTO categories (department_id, code, name_en, name_hi, is_emergency, emergency_guidance_en, emergency_guidance_hi, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const getCat = db.prepare('SELECT id FROM categories WHERE code = ?');
  const insSub = db.prepare(
    'INSERT OR IGNORE INTO subcategories (category_id, code, name_en, name_hi, is_emergency, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
  );

  TAXONOMY.forEach((dept) => {
    insDept.run(dept.code, dept.name_en, dept.name_hi, dept.sla_hours);
    const deptId = getDept.get(dept.code).id;
    dept.categories.forEach((cat, cIdx) => {
      insCat.run(
        deptId,
        cat.code,
        cat.name_en,
        cat.name_hi,
        cat.is_emergency || 0,
        cat.emergency_guidance_en || null,
        cat.emergency_guidance_hi || null,
        cIdx + 1
      );
      const catId = getCat.get(cat.code).id;
      cat.subcategories.forEach((sub, sIdx) => {
        insSub.run(catId, sub.code, sub.name_en, sub.name_hi, sub.is_emergency || 0, sIdx + 1);
      });
    });
  });

  // 3. Seed 6 Promotional Banners
  const bannerCount = db.prepare('SELECT COUNT(*) as c FROM promotional_banners').get().c;
  if (bannerCount === 0) {
    const insBanner = db.prepare(
      'INSERT INTO promotional_banners (slot_number, title_en, title_hi, message_en, message_hi, image_url, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
    );
    const banners = [
      [1, 'Clean Madhya Pradesh', 'स्वच्छ मध्य प्रदेश', 'Clean Madhya Pradesh, Healthy Madhya Pradesh. Let us contribute to making our city clean and beautiful.', 'स्वच्छ मध्य प्रदेश, स्वस्थ मध्य प्रदेश। आइए, अपने शहर को स्वच्छ और सुंदर बनाने में योगदान दें।', '/banners/banner-1.svg', 1],
      [2, 'Water Conservation', 'जल संरक्षण', 'Water is tomorrow. Save water, secure the future.', 'जल है तो कल है। पानी बचाएं, भविष्य सुरक्षित बनाएं।', '/banners/banner-2.svg', 2],
      [3, 'Digital Governance', 'डिजिटल शासन', 'Digital Madhya Pradesh, Transparent Governance. Your grievance, our responsibility.', 'डिजिटल मध्य प्रदेश, पारदर्शी शासन। आपकी शिकायत, हमारी जिम्मेदारी।', '/banners/banner-3.svg', 3],
      [4, 'Education for Everyone', 'सभी के लिए शिक्षा', 'Educated Citizen, Empowered Madhya Pradesh. Every child deserves better education.', 'शिक्षित नागरिक, सशक्त मध्य प्रदेश। हर बच्चे को बेहतर शिक्षा का अवसर मिले।', '/banners/banner-4.svg', 4],
      [5, 'Strong Infrastructure', 'मजबूत अधोसंरचना', 'Better roads, better facilities, better future. Your participation in development is essential.', 'बेहतर सड़कें, बेहतर सुविधाएं, बेहतर भविष्य। विकास में आपकी भागीदारी जरूरी है।', '/banners/banner-5.svg', 5],
      [6, 'Citizen Participation', 'नागरिक सहभागिता', 'Your voice is the beginning of change. Register a grievance, join the resolution process.', 'आपकी आवाज़ बदलाव की शुरुआत है। शिकायत दर्ज करें, समाधान की प्रक्रिया से जुड़ें।', '/banners/banner-6.svg', 6]
    ];
    banners.forEach((b) => insBanner.run(...b));
  }

  // 4. Seed FAQs & Announcements
  const faqCount = db.prepare('SELECT COUNT(*) as c FROM faqs').get().c;
  if (faqCount === 0) {
    const insFaq = db.prepare('INSERT INTO faqs (question_en, question_hi, answer_en, answer_hi, category, sort_order) VALUES (?, ?, ?, ?, ?, ?)');
    insFaq.run(
      'How does the AI Grievance Intelligence system help?',
      'AI शिकायत इंटेलिजेंस प्रणाली कैसे मदद करती है?',
      'Our multi-stage AI classifies your complaint in Hindi or English, detects recurring root causes across your district, and routes it to the right department without ever auto-rejecting any citizen submission.',
      'हमारा AI आपकी हिंदी या अंग्रेजी शिकायत को सही विभाग में वर्गीकृत करता है और जिले में बार-बार होने वाली समस्याओं के मूल कारणों की पहचान करता है।',
      'general',
      1
    );
    insFaq.run(
      'What should I do in an emergency like a live power wire or medical crisis?',
      'बिजली के टूटे तार या चिकित्सा आपातकाल में क्या करें?',
      'Emergency safety complaints are flagged immediately with helpline numbers (112, 108, 1912). Please call the emergency helpline first for immediate life-safety response.',
      'आपातकालीन शिकायतों को तुरंत चिह्नित किया जाता है। कृपया जीवन-सुरक्षा के लिए पहले 112, 108 या 1912 पर कॉल करें।',
      'emergency',
      2
    );
    insFaq.run(
      'How is citizen privacy protected on the public dashboard and district map?',
      'सार्वजनिक डैशबोर्ड और जिला मानचित्र पर नागरिक की गोपनीयता कैसे सुरक्षित रहती है?',
      'Public dashboards and district maps display only aggregated district-level and department-level metrics. Citizen names, phone numbers, and exact home addresses are never publicly exposed.',
      'सार्वजनिक डैशबोर्ड और मानचित्र पर केवल जिला और विभाग स्तर के समेकित आंकड़े दिखते हैं। किसी भी नागरिक का नाम, फोन या सटीक पता सार्वजनिक नहीं किया जाता।',
      'privacy',
      3
    );
  }

  const annCount = db.prepare('SELECT COUNT(*) as c FROM announcements').get().c;
  if (annCount === 0) {
    const insAnn = db.prepare('INSERT INTO announcements (title_en, title_hi, content_en, content_hi) VALUES (?, ?, ?, ?)');
    insAnn.run(
      'MP Grievance Intelligence V2 Live',
      'एमपी शिकायत इंटेलिजेंस V2 लाइव',
      'Now supporting 11 departments, 50+ subcategories, bilingual Hindi/English AI classification, and district root-cause intelligence.',
      'अब 11 विभाग, 50+ उप-श्रेणियां, द्विभाषी AI वर्गीकरण और जिला स्तरीय मूल-कारण विश्लेषण उपलब्ध है।'
    );
    insAnn.run(
      'Preventive Monsoon Infrastructure Inspection Drive',
      'मानसून पूर्व बुनियादी ढांचा निरीक्षण अभियान',
      'District officers are reviewing recurring drainage, pothole, and transformer overload clusters across Bhopal, Indore, Gwalior, and Jabalpur.',
      'भोपाल, इंदौर, ग्वालियर और जबलपुर में बार-बार होने वाली जल निकासी, सड़क और ट्रांसफार्मर समस्याओं की समीक्षा की जा रही है।'
    );
  }

  // 5. Seed Synthetic Demo Complaints & Root-Cause Clusters
  const compCount = db.prepare('SELECT COUNT(*) as c FROM complaints').get().c;
  if (compCount === 0) {
    const citizenId = db.prepare("SELECT id FROM users WHERE role = 'citizen' LIMIT 1").get()?.id || 1;
    const officerId = db.prepare("SELECT id FROM users WHERE role = 'officer' LIMIT 1").get()?.id || 2;

    const getIds = (deptCode, catCode, subCode) => {
      const d = db.prepare('SELECT id FROM departments WHERE code = ?').get(deptCode);
      const c = db.prepare('SELECT id FROM categories WHERE code = ?').get(catCode);
      const s = db.prepare('SELECT id FROM subcategories WHERE code = ?').get(subCode);
      return { dId: d?.id, cId: c?.id, sId: s?.id };
    };

    const insComp = db.prepare(`
      INSERT INTO complaints (
        reference_number, citizen_id, department_id, category_id, subcategory_id,
        title, description, language, district, location_area, status, priority, is_emergency,
        assigned_officer_id, ai_predicted_department, ai_predicted_category, ai_predicted_subcategory,
        ai_intent, ai_keywords, ai_confidence, ai_reason, reopened_count, is_synthetic, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))
    `);

    const wIds = getIds('WATER_SANITATION', 'WATER_SUPPLY', 'PIPELINE_LEAKAGE');
    const eIds = getIds('ELECTRICITY_ENERGY', 'POWER_SUPPLY', 'TRANSFORMER_FAILURE');
    const rIds = getIds('ROADS_INFRA', 'ROAD_CONDITION', 'POTHOLES');
    const mIds = getIds('MUNICIPAL_SERVICES', 'SANITATION_WASTE', 'GARBAGE_COLLECTION');
    const hIds = getIds('HEALTH_MEDICAL', 'HOSPITAL_SERVICES', 'MEDICINE_AVAILABILITY');
    const aIds = getIds('AGRICULTURE', 'FARMER_SUPPORT', 'IRRIGATION_PROBLEMS');
    const edIds = getIds('EDUCATION', 'SCHOOL_SERVICES', 'SCHOOL_INFRASTRUCTURE');
    const pdsIds = getIds('PDS', 'RATION_SERVICES', 'RATION_DISTRIBUTION');

    const demoComplaints = [
      ['MPG-2026-1001', citizenId, wIds.dId, wIds.cId, wIds.sId, 'Main pipeline leakage in Ward 14', 'Drinking water pipeline has been leaking for 4 days causing low pressure in Kolar Road.', 'en', 'Bhopal', 'Kolar Road Ward 14', 'in_progress', 'high', 0, officerId, 'Water and Sanitation', 'Water Supply & Quality', 'Pipeline leakage', 'infrastructure_repair', '["pipeline","leakage","water","pressure"]', 0.91, 'Matched keywords: pipeline, leakage, drinking water', 1, '-6 days'],
      ['MPG-2026-1002', citizenId, wIds.dId, wIds.cId, wIds.sId, 'कोलार रोड में पानी की पाइपलाइन फूटी है', 'पिछले तीन दिनों से मुख्य पाइपलाइन से पानी बह रहा है और घरों में गंदा पानी आ रहा है।', 'hi', 'Bhopal', 'Kolar Road', 'reopened', 'high', 0, officerId, 'Water and Sanitation', 'Water Supply & Quality', 'Pipeline leakage', 'infrastructure_repair', '["पाइपलाइन","पानी","गंदा"]', 0.89, 'Hindi keyword match: पाइपलाइन, पानी', 2, '-5 days'],
      ['MPG-2026-1003', citizenId, eIds.dId, eIds.cId, eIds.sId, 'Frequent transformer tripping in Vijay Nagar', 'Transformer sparks every evening causing 5-hour power outages in Vijay Nagar Sector B.', 'en', 'Indore', 'Vijay Nagar Sector B', 'under_review', 'critical', 1, officerId, 'Electricity and Energy', 'Power Supply & Infrastructure', 'Transformer failure', 'emergency_outage', '["transformer","sparks","power","outages"]', 0.94, 'Emergency keyword: transformer sparks', 0, '-4 days'],
      ['MPG-2026-1004', citizenId, rIds.dId, rIds.cId, rIds.sId, 'Deep potholes on AB Road near Dewas Naka', 'Heavy monsoon potholes causing traffic jams and two-wheeler accidents.', 'en', 'Indore', 'Dewas Naka', 'submitted', 'high', 0, null, 'Roads and Infrastructure', 'Road & Bridge Maintenance', 'Potholes', 'road_repair', '["potholes","road","accidents"]', 0.88, 'Matched road safety & pothole terms', 0, '-3 days'],
      ['MPG-2026-1005', citizenId, mIds.dId, mIds.cId, mIds.sId, 'कचरा गाड़ी 5 दिन से नहीं आई', 'महारानी लक्ष्मीबाई नगर में कचरा संग्रहण वाहन नियमित नहीं आ रहा है।', 'hi', 'Gwalior', 'Lashkar', 'resolved', 'medium', 0, officerId, 'Municipal Services', 'Waste & Cleanliness', 'Garbage collection', 'sanitation_service', '["कचरा","संग्रहण"]', 0.86, 'Matched Hindi sanitation terms', 0, '-3 days'],
      ['MPG-2026-1006', citizenId, hIds.dId, hIds.cId, hIds.sId, 'Essential medicines out of stock at CHC', 'Insulin and basic antibiotics unavailable at Community Health Centre for 1 week.', 'en', 'Jabalpur', 'Ranjhi', 'under_review', 'high', 0, officerId, 'Health and Medical Services', 'Hospital & Emergency Care', 'Medicine availability', 'medical_supply', '["medicines","stock","health"]', 0.90, 'Matched health & medicine availability', 0, '-2 days'],
      ['MPG-2026-1007', citizenId, aIds.dId, aIds.cId, aIds.sId, 'Canal irrigation water blockage in Ujjain rural', 'Sub-minor canal gate jammed preventing irrigation supply to 40 farms.', 'en', 'Ujjain', 'Barnagar', 'resolved', 'high', 0, officerId, 'Agriculture', 'Crop, Irrigation & Inputs', 'Irrigation problems', 'farmer_relief', '["irrigation","canal"]', 0.87, 'Matched agriculture irrigation keywords', 0, '-2 days'],
      ['MPG-2026-1008', citizenId, edIds.dId, edIds.cId, edIds.sId, 'सरकारी स्कूल में पेयजल व शौचालय मरम्मत', 'शासकीय उच्चतर माध्यमिक विद्यालय में शौचालय और पानी की टंकी की मरम्मत आवश्यक है।', 'hi', 'Sagar', 'Makronia', 'in_progress', 'medium', 0, officerId, 'Education', 'Schools & Scholarships', 'Government school infrastructure', 'education_infra', '["स्कूल","शौचालय"]', 0.84, 'Matched Hindi education keywords', 0, '-1 days'],
      ['MPG-2026-1009', citizenId, pdsIds.dId, pdsIds.cId, pdsIds.sId, 'Fair price shop irregular timings in Rewa', 'Ration shop opening only 2 days a month causing long queues.', 'en', 'Rewa', 'Civil Lines', 'submitted', 'medium', 0, null, 'Public Distribution System', 'Ration & Fair Price Shops', 'Ration distribution', 'welfare_distribution', '["ration","shop"]', 0.85, 'Matched PDS ration distribution terms', 0, '-1 days'],
      ['MPG-2026-1010', citizenId, wIds.dId, wIds.cId, wIds.sId, 'Low water pressure in Satna Ward 8', 'Morning water supply stops after 15 minutes due to valve leak.', 'en', 'Satna', 'Kolgawan', 'resolved', 'medium', 0, officerId, 'Water and Sanitation', 'Water Supply & Quality', 'Pipeline leakage', 'infrastructure_repair', '["water","leak"]', 0.88, 'Matched water supply & leak terms', 1, '0 days']
    ];

    demoComplaints.forEach((c) => insComp.run(...c));

    // Seed Root Cause Clusters (clearly marked synthetic + AI hypothesis vs confirmed)
    const insCluster = db.prepare(`
      INSERT INTO root_cause_clusters (
        cluster_code, title_en, title_hi, department_id, district, category_id,
        complaint_count, reopened_rate, trend_direction, problem_summary,
        supporting_evidence, possible_root_causes, alternative_explanations,
        confidence_level, recommended_investigation, preventive_intervention,
        verification_status, is_synthetic
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const c1 = insCluster.run(
      'RC-BPL-WATER-01',
      'Recurring Pipeline Ruptures in Kolar Road',
      'कोलार रोड में बार-बार पाइपलाइन क्षति',
      wIds.dId, 'Bhopal', wIds.cId,
      14, 0.36, 'rising',
      '14 complaints in 21 days regarding pipeline leakage and water contamination along Kolar Road.',
      'High reopening rate (36%) after temporary clamp repairs; 2 bilingual complaints linked.',
      'Aging asbestos-cement distribution pipes unable to handle peak pressure surges.',
      'Unauthorized excavation by private telecom/cable contractors.',
      'high',
      'Conduct pressure-zone audit and acoustic leak detection across Kolar Ward 14.',
      'Replace 1.2 km of aging feeder line with HDPE pipes and install pressure-reducing valves.',
      'ai_hypothesis'
    );

    const c2 = insCluster.run(
      'RC-IND-PWR-02',
      'Evening Transformer Overload in Vijay Nagar',
      'विजय नगर में शाम के समय ट्रांसफार्मर ओवरलोड',
      eIds.dId, 'Indore', eIds.cId,
      9, 0.22, 'rising',
      '9 complaints of voltage fluctuation and transformer tripping between 7 PM and 11 PM.',
      'Load spike correlates with commercial AC usage and unapproved connections.',
      'Distribution transformer capacity (250 kVA) exceeded by 35% during peak evening hours.',
      'Faulty LT breaker or loose jumper connections.',
      'medium',
      'Install smart load-logger on Feeder-4 for 72 hours.',
      'Upgrade transformer to 400 kVA and balance phase loads.',
      'confirmed'
    );

    insCluster.run(
      'RC-IND-ROAD-03',
      'Monsoon Drainage Erosion on AB Road',
      'एबी रोड पर जलभराव से सड़क क्षति',
      rIds.dId, 'Indore', rIds.cId,
      7, 0.29, 'stable',
      '7 complaints citing recurring potholes at Dewas Naka junction after patch repairs.',
      'Stormwater drain blockage causes water pooling under bitumen layer.',
      'Inadequate sub-base drainage causing premature asphalt stripping.',
      'Overloaded heavy freight vehicles bypassing weighbridge.',
      'medium',
      'Inspect stormwater culvert gradient near Dewas Naka.',
      'Clear blocked culvert and relay concrete-mastic junction apron.',
      'under_investigation'
    );

    const insInt = db.prepare(`
      INSERT INTO interventions (cluster_id, title, description, department_id, district, assigned_officer_id, status, effectiveness_score, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insInt.run(
      Number(c1.lastInsertRowid),
      'Kolar Road Pressure Valve & HDPE Replacement',
      'Scheduled preventive replacement of high-leakage segment.',
      wIds.dId, 'Bhopal', officerId, 'in_progress', 78.5, officerId
    );
    insInt.run(
      Number(c2.lastInsertRowid),
      'Vijay Nagar 400 kVA Transformer Upgrade',
      'Load balancing and feeder upgrade completed for Sector B.',
      eIds.dId, 'Indore', officerId, 'completed', 91.0, officerId
    );
  }

  // 6. Seed Default Configurable Escalation Policies
  const policyCount = db.prepare('SELECT COUNT(*) as c FROM escalation_policies').get().c;
  if (policyCount === 0) {
    const insPol = db.prepare('INSERT INTO escalation_policies (priority, sla_hours, auto_escalate_after_hours, repeat_threshold) VALUES (?, ?, ?, ?)');
    insPol.run('critical', 12, 6, 2);
    insPol.run('high', 24, 18, 3);
    insPol.run('medium', 72, 48, 4);
    insPol.run('low', 120, 96, 5);
  }

  // 7. Seed Initial Complaint History for existing complaints lacking timeline entries
  const histCount = db.prepare('SELECT COUNT(*) as c FROM complaint_history').get().c;
  if (histCount === 0) {
    const existingComps = db.prepare('SELECT id, status, created_at FROM complaints').all();
    const insHist = db.prepare('INSERT INTO complaint_history (complaint_id, stage, status, actor_role, note, is_public, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)');
    for (const c of existingComps) {
      insHist.run(c.id, 'submitted', 'submitted', 'citizen', 'Complaint registered and AI triage completed.', c.created_at);
      if (c.status !== 'submitted') {
        insHist.run(c.id, c.status === 'resolved' ? 'resolution_submitted' : 'under_investigation', c.status, 'officer', `Current stage: ${c.status}`, c.created_at);
      }
    }
  }
}
