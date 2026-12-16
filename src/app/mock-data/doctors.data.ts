import type { ConsultMode, Doctor, ExperienceItem, L10n, PortraitSeed, WeeklySchedule } from '@models';
import { day } from './mock-time';
import { currentYear } from './seed-utils';

/**
 * 26 fictional doctors: two per specialization plus two pending applications
 * (d25, d26). Every name, institute, registration number and award is made up.
 */

// ---- Weekly schedule templates -------------------------------------------------

const r = (start: string, end: string) => ({ start, end });

const SCHEDULES = {
  /** Seven-day GP practice (the demo doctor), so "today" always has slots. */
  everyday: {
    mon: [r('09:00', '13:00'), r('17:00', '20:00')],
    tue: [r('09:00', '13:00'), r('17:00', '20:00')],
    wed: [r('09:00', '13:00'), r('17:00', '20:00')],
    thu: [r('09:00', '13:00'), r('17:00', '20:00')],
    fri: [r('09:00', '13:00'), r('17:00', '20:00')],
    sat: [r('09:00', '13:00')],
    sun: [r('10:00', '13:00')],
  },
  fullWeek: {
    mon: [r('09:00', '13:00'), r('16:00', '19:00')],
    tue: [r('09:00', '13:00'), r('16:00', '19:00')],
    wed: [r('09:00', '13:00'), r('16:00', '19:00')],
    thu: [r('09:00', '13:00'), r('16:00', '19:00')],
    fri: [r('09:00', '13:00'), r('16:00', '19:00')],
    sat: [r('09:00', '13:00')],
  },
  mornings: {
    mon: [r('10:00', '14:00')],
    tue: [r('10:00', '14:00')],
    wed: [r('10:00', '14:00')],
    thu: [r('10:00', '14:00')],
    fri: [r('10:00', '14:00')],
    sat: [r('10:00', '13:00')],
  },
  evenings: {
    mon: [r('16:00', '20:00')],
    tue: [r('16:00', '20:00')],
    wed: [r('16:00', '20:00')],
    thu: [r('16:00', '20:00')],
    fri: [r('16:00', '20:00')],
    sat: [r('11:00', '15:00')],
  },
  alternate: {
    mon: [r('09:30', '13:30'), r('15:00', '18:00')],
    tue: [r('14:00', '19:00')],
    wed: [r('09:30', '13:30'), r('15:00', '18:00')],
    thu: [r('14:00', '19:00')],
    fri: [r('09:30', '13:30'), r('15:00', '18:00')],
    sat: [r('10:00', '14:00')],
  },
  midday: {
    mon: [r('11:00', '17:00')],
    tue: [r('11:00', '17:00')],
    thu: [r('11:00', '17:00')],
    fri: [r('11:00', '17:00')],
    sat: [r('10:00', '14:00')],
  },
} satisfies Record<string, WeeklySchedule>;

type ScheduleKey = keyof typeof SCHEDULES;

// ---- Per-specialization templates ---------------------------------------------

interface SpecTemplate {
  specialist: L10n;
  degree: string;
  expertise: string[];
  services: string[];
}

const SPEC: Record<string, SpecTemplate> = {
  'general-physician': {
    specialist: { en: 'general physician', hi: 'सामान्य चिकित्सक' },
    degree: 'MD (General Medicine)',
    expertise: ['Fever and infections', 'Diabetes care', 'Blood pressure', 'Thyroid disorders', 'Lifestyle counselling', 'Preventive check-ups'],
    services: ['General consultation', 'Health check-up', 'Diabetes review', 'Vaccination advice', 'Lab report review'],
  },
  cardiology: {
    specialist: { en: 'cardiologist', hi: 'हृदय रोग विशेषज्ञ' },
    degree: 'DM (Cardiology)',
    expertise: ['High blood pressure', 'Coronary artery disease', 'Heart rhythm disorders', 'Heart failure', 'Cholesterol management'],
    services: ['ECG review', 'Echocardiography', 'Treadmill test', 'Cardiac risk assessment', 'Post-procedure follow-up'],
  },
  dermatology: {
    specialist: { en: 'dermatologist', hi: 'त्वचा रोग विशेषज्ञ' },
    degree: 'MD (Dermatology)',
    expertise: ['Acne and scars', 'Eczema', 'Psoriasis', 'Hair fall', 'Pigmentation', 'Skin allergies'],
    services: ['Skin consultation', 'Chemical peel', 'Acne scar treatment', 'Hair-fall evaluation', 'Patch testing'],
  },
  pediatrics: {
    specialist: { en: 'pediatrician', hi: 'बाल रोग विशेषज्ञ' },
    degree: 'MD (Pediatrics)',
    expertise: ['Newborn care', 'Childhood vaccinations', 'Growth and development', 'Childhood asthma', 'Nutrition'],
    services: ['Well-baby check-up', 'Vaccination', 'Growth monitoring', 'Developmental screening', 'Nutrition counselling'],
  },
  orthopedics: {
    specialist: { en: 'orthopedic surgeon', hi: 'हड्डी रोग विशेषज्ञ' },
    degree: 'MS (Orthopaedics)',
    expertise: ['Knee and hip pain', 'Sports injuries', 'Back and neck pain', 'Fractures', 'Arthritis'],
    services: ['Joint assessment', 'Fracture care', 'Sports injury rehab plan', 'Joint injection', 'Arthroscopy consultation'],
  },
  gynecology: {
    specialist: { en: 'gynecologist', hi: 'स्त्री रोग विशेषज्ञ' },
    degree: 'MS (Obstetrics & Gynaecology)',
    expertise: ['Pregnancy care', 'PCOS', 'Menstrual disorders', 'Menopause', 'Fertility counselling'],
    services: ['Antenatal check-up', 'Pap smear', 'Pelvic ultrasound review', 'Family planning advice', 'Menopause clinic'],
  },
  neurology: {
    specialist: { en: 'neurologist', hi: 'न्यूरोलॉजिस्ट' },
    degree: 'DM (Neurology)',
    expertise: ['Migraine and headache', 'Epilepsy', 'Stroke recovery', 'Nerve pain', 'Sleep disorders', 'Memory concerns'],
    services: ['Neurological examination', 'EEG review', 'Nerve conduction study', 'Headache clinic', 'Stroke follow-up'],
  },
  ent: {
    specialist: { en: 'ENT specialist', hi: 'ईएनटी विशेषज्ञ' },
    degree: 'MS (ENT)',
    expertise: ['Sinusitis', 'Ear infections', 'Hearing loss', 'Tonsillitis', 'Voice problems', 'Vertigo'],
    services: ['Ear examination', 'Hearing test', 'Nasal endoscopy', 'Ear wax removal', 'Tonsil consultation'],
  },
  ophthalmology: {
    specialist: { en: 'ophthalmologist', hi: 'नेत्र रोग विशेषज्ञ' },
    degree: 'MS (Ophthalmology)',
    expertise: ['Cataract', 'Glaucoma', 'Refractive errors', 'Dry eyes', 'Diabetic eye disease'],
    services: ['Comprehensive eye exam', 'Vision test', 'Cataract evaluation', 'Retina screening', 'Contact-lens fitting'],
  },
  psychiatry: {
    specialist: { en: 'psychiatrist', hi: 'मनोचिकित्सक' },
    degree: 'MD (Psychiatry)',
    expertise: ['Anxiety', 'Depression', 'Stress management', 'Sleep problems', 'Adult ADHD', 'Addiction recovery'],
    services: ['Psychiatric consultation', 'Medication review', 'Counselling referral', 'Sleep assessment', 'Follow-up sessions'],
  },
  dentistry: {
    specialist: { en: 'dentist', hi: 'दंत चिकित्सक' },
    degree: 'MDS (Conservative Dentistry)',
    expertise: ['Tooth decay', 'Gum disease', 'Root canal treatment', 'Tooth sensitivity', 'Smile care'],
    services: ['Dental check-up', 'Scaling and polishing', 'Fillings', 'Root canal treatment', 'Teeth whitening'],
  },
  gastroenterology: {
    specialist: { en: 'gastroenterologist', hi: 'पेट रोग विशेषज्ञ' },
    degree: 'DM (Gastroenterology)',
    expertise: ['Acidity and reflux', 'Irritable bowel syndrome', 'Fatty liver', 'Constipation', 'Gut infections'],
    services: ['GI consultation', 'Endoscopy consultation', 'Liver function review', 'Diet counselling', 'Colonoscopy consultation'],
  },
};

/** Fictional institutes only. */
const MBBS_SCHOOLS = [
  'Kaveri Valley Medical College, Mysuru',
  'Eastbridge Institute of Medical Sciences, Kolkata',
  'Lotus Valley Medical College, Lucknow',
  'Northgate Medical College, Chandigarh',
  'Coastal Institute of Medical Sciences, Kochi',
  'Western Plains Medical College, Jaipur',
];
const PG_SCHOOLS = [
  'Riverside Postgraduate Institute, Bhopal',
  'Hillcrest Institute of Medical Research, Dehradun',
  'Greenfield Medical University, Nagpur',
  'Sunvale Institute of Health Sciences, Vadodara',
];

const HOSPITAL_INFO: Record<string, { name: string; state: string; languages: string[] }> = {
  h1: { name: 'Sunrise Multispeciality Hospital', state: 'KA', languages: ['English', 'Hindi', 'Kannada'] },
  h2: { name: 'Green Valley Family Clinic', state: 'KA', languages: ['English', 'Kannada', 'Hindi'] },
  h3: { name: 'BrightSight Eye Care', state: 'KA', languages: ['English', 'Kannada', 'Tamil'] },
  h4: { name: 'Harbourline Hospital', state: 'MH', languages: ['English', 'Hindi', 'Marathi'] },
  h6: { name: 'Capital Care Hospital', state: 'DL', languages: ['English', 'Hindi', 'Punjabi'] },
  h7: { name: 'Silver Oak Super Speciality Hospital', state: 'HR', languages: ['English', 'Hindi'] },
  h8: { name: 'Deccan Health City Hospital', state: 'TS', languages: ['English', 'Telugu', 'Hindi', 'Urdu'] },
  h9: { name: 'Riverbend Hospital', state: 'MH', languages: ['English', 'Marathi', 'Hindi'] },
  h10: { name: 'Seashell Medical Centre', state: 'TN', languages: ['English', 'Tamil'] },
};

// ---- Compact per-doctor inputs -------------------------------------------------

interface DoctorInput {
  id: string;
  name: string;
  gender: 'male' | 'female';
  spec: string;
  sub?: string;
  hospitalId: string;
  exp: number;
  fee: number;
  videoFee?: number;
  rating: number;
  reviews: number;
  schedule: ScheduleKey;
  slot: 15 | 20 | 30;
  instant: boolean;
  featured?: boolean;
  status?: 'active' | 'pending';
  accepting?: boolean;
  /** Blocked day offsets from today. */
  blocked?: number[];
  joinedDaysAgo: number;
  portrait: PortraitSeed;
  /** One sentence about the doctor's focus, in both languages. */
  focus: L10n;
  awards?: string[];
  extraLanguages?: string[];
}

const DOCTORS: DoctorInput[] = [
  {
    id: 'd1', name: 'Dr. Ananya Rao', gender: 'female', spec: 'general-physician', sub: 'Family medicine',
    hospitalId: 'h1', exp: 14, fee: 500, videoFee: 400, rating: 4.8, reviews: 412, schedule: 'everyday', slot: 15,
    instant: false, featured: true, blocked: [9], joinedDaysAgo: 720,
    portrait: { skin: 3, hair: 'bun', hairColor: 'black', facialHair: 'none', glasses: true, bindi: true, bg: 'teal' },
    focus: {
      en: 'She is known for unhurried consultations and practical advice on diabetes, blood pressure and everyday family health.',
      hi: 'वे इत्मीनान से परामर्श और डायबिटीज़, रक्तचाप तथा परिवार के रोज़मर्रा के स्वास्थ्य पर व्यावहारिक सलाह के लिए जानी जाती हैं।',
    },
    awards: ['Excellence in Primary Care, Karnataka Family Physicians Forum (fictional), 2022'],
  },
  {
    id: 'd2', name: 'Dr. Vikram Nair', gender: 'male', spec: 'general-physician', sub: 'Internal medicine',
    hospitalId: 'h8', exp: 9, fee: 400, videoFee: 350, rating: 4.5, reviews: 186, schedule: 'fullWeek', slot: 15,
    instant: true, joinedDaysAgo: 540,
    portrait: { skin: 4, hair: 'short', hairColor: 'black', facialHair: 'stubble', glasses: false, bg: 'blue' },
    focus: {
      en: 'He focuses on fevers, infections and long-term care for thyroid and lifestyle conditions.',
      hi: 'वे बुखार, संक्रमण और थायरॉइड तथा जीवनशैली से जुड़ी बीमारियों की लंबी देखभाल पर ध्यान देते हैं।',
    },
    extraLanguages: ['Malayalam'],
  },
  {
    id: 'd3', name: 'Dr. Rajesh Kulkarni', gender: 'male', spec: 'cardiology', sub: 'Preventive cardiology',
    hospitalId: 'h9', exp: 22, fee: 1200, videoFee: 900, rating: 4.9, reviews: 584, schedule: 'alternate', slot: 20,
    instant: true, featured: true, blocked: [12], joinedDaysAgo: 900,
    portrait: { skin: 3, hair: 'side-part', hairColor: 'grey', facialHair: 'moustache', glasses: true, bg: 'navy' },
    focus: {
      en: 'He helps patients bring blood pressure and cholesterol under control before problems begin.',
      hi: 'वे मरीज़ों को समस्या शुरू होने से पहले ही रक्तचाप और कोलेस्ट्रॉल नियंत्रित करने में मदद करते हैं।',
    },
    awards: ['Lifetime Contribution to Heart Health, Western India Cardiac Society (fictional), 2021', 'Best Teaching Faculty, Riverside Postgraduate Institute, 2016'],
  },
  {
    id: 'd4', name: 'Dr. Meera Krishnan', gender: 'female', spec: 'cardiology', sub: 'Heart rhythm disorders',
    hospitalId: 'h1', exp: 16, fee: 1100, videoFee: 850, rating: 4.7, reviews: 328, schedule: 'mornings', slot: 20,
    instant: false, joinedDaysAgo: 610,
    portrait: { skin: 4, hair: 'long', hairColor: 'black', facialHair: 'none', glasses: false, bindi: true, bg: 'pink' },
    focus: {
      en: 'She looks after people with palpitations, irregular heartbeat and heart failure.',
      hi: 'वे धड़कन तेज़ होने, अनियमित दिल की धड़कन और हार्ट फ़ेल्योर वाले लोगों की देखभाल करती हैं।',
    },
    extraLanguages: ['Tamil'],
  },
  {
    id: 'd5', name: 'Dr. Sneha Kapoor', gender: 'female', spec: 'dermatology', sub: 'Clinical and cosmetic dermatology',
    hospitalId: 'h6', exp: 11, fee: 800, videoFee: 600, rating: 4.8, reviews: 467, schedule: 'midday', slot: 15,
    instant: true, featured: true, joinedDaysAgo: 480,
    portrait: { skin: 2, hair: 'bob', hairColor: 'dark-brown', facialHair: 'none', glasses: false, bg: 'purple' },
    focus: {
      en: 'She treats acne, pigmentation and hair fall with simple, sustainable skin-care routines.',
      hi: 'वे मुहाँसे, दाग-धब्बे और बाल झड़ने का इलाज आसान और टिकाऊ स्किन-केयर रूटीन के साथ करती हैं।',
    },
  },
  {
    id: 'd6', name: 'Dr. Farhan Qureshi', gender: 'male', spec: 'dermatology', sub: 'Pediatric dermatology',
    hospitalId: 'h2', exp: 7, fee: 700, videoFee: 500, rating: 4.4, reviews: 132, schedule: 'evenings', slot: 15,
    instant: false, joinedDaysAgo: 300,
    portrait: { skin: 3, hair: 'short', hairColor: 'black', facialHair: 'beard', glasses: true, bg: 'green' },
    focus: {
      en: 'He has a special interest in eczema and skin allergies in children.',
      hi: 'बच्चों में एक्ज़िमा और त्वचा की एलर्जी में उनकी ख़ास रुचि है।',
    },
    extraLanguages: ['Urdu'],
  },
  {
    id: 'd7', name: 'Dr. Priya Menon', gender: 'female', spec: 'pediatrics', sub: 'Newborn and child care',
    hospitalId: 'h2', exp: 12, fee: 600, videoFee: 450, rating: 4.8, reviews: 392, schedule: 'fullWeek', slot: 15,
    instant: true, joinedDaysAgo: 660,
    portrait: { skin: 4, hair: 'ponytail', hairColor: 'black', facialHair: 'none', glasses: false, bindi: true, bg: 'amber' },
    focus: {
      en: 'Parents appreciate her calm approach to vaccinations, feeding and growth milestones.',
      hi: 'टीकाकरण, खान-पान और विकास के पड़ावों पर उनके शांत तरीक़े की माता-पिता सराहना करते हैं।',
    },
    extraLanguages: ['Malayalam'],
  },
  {
    id: 'd8', name: 'Dr. Aditya Joshi', gender: 'male', spec: 'pediatrics', sub: 'Pediatric asthma and allergy',
    hospitalId: 'h7', exp: 8, fee: 650, videoFee: 500, rating: 4.5, reviews: 174, schedule: 'alternate', slot: 15,
    instant: true, blocked: [6], joinedDaysAgo: 420,
    portrait: { skin: 2, hair: 'side-part', hairColor: 'dark-brown', facialHair: 'none', glasses: true, bg: 'teal' },
    focus: {
      en: 'He helps children with asthma and allergies stay active and miss fewer school days.',
      hi: 'वे अस्थमा और एलर्जी वाले बच्चों को सक्रिय रहने और स्कूल कम छोड़ने में मदद करते हैं।',
    },
  },
  {
    id: 'd9', name: 'Dr. Suresh Pillai', gender: 'male', spec: 'orthopedics', sub: 'Joint replacement and sports injuries',
    hospitalId: 'h10', exp: 24, fee: 1000, videoFee: 700, rating: 4.8, reviews: 521, schedule: 'mornings', slot: 20,
    instant: true, featured: true, joinedDaysAgo: 870,
    portrait: { skin: 5, hair: 'bald', hairColor: 'grey', facialHair: 'moustache', glasses: true, bg: 'navy' },
    focus: {
      en: 'He treats knee and hip problems and guides athletes back to sport after injury.',
      hi: 'वे घुटने और कूल्हे की समस्याओं का इलाज करते हैं और चोट के बाद खिलाड़ियों को खेल में लौटने में मदद करते हैं।',
    },
    awards: ['Outstanding Orthopaedic Surgeon, Southern Bone & Joint Forum (fictional), 2019'],
    extraLanguages: ['Malayalam'],
  },
  {
    id: 'd10', name: 'Dr. Kavita Deshmukh', gender: 'female', spec: 'orthopedics', sub: 'Spine care',
    hospitalId: 'h4', exp: 13, fee: 900, videoFee: 650, rating: 4.6, reviews: 241, schedule: 'evenings', slot: 20,
    instant: false, joinedDaysAgo: 510,
    portrait: { skin: 3, hair: 'long', hairColor: 'dark-brown', facialHair: 'none', glasses: true, bg: 'blue' },
    focus: {
      en: 'She manages back and neck pain with exercise-first, surgery-last care.',
      hi: 'वे कमर और गर्दन के दर्द का इलाज व्यायाम को पहले और सर्जरी को आख़िरी विकल्प मानकर करती हैं।',
    },
  },
  {
    id: 'd11', name: 'Dr. Swathi Reddy', gender: 'female', spec: 'gynecology', sub: 'High-risk pregnancy',
    hospitalId: 'h8', exp: 18, fee: 900, videoFee: 700, rating: 4.9, reviews: 498, schedule: 'fullWeek', slot: 20,
    instant: true, featured: true, joinedDaysAgo: 780,
    portrait: { skin: 4, hair: 'bun', hairColor: 'black', facialHair: 'none', glasses: false, bindi: true, bg: 'pink' },
    focus: {
      en: 'She supports women through pregnancy, PCOS and menopause with clear, caring guidance.',
      hi: 'वे गर्भावस्था, पीसीओएस और रजोनिवृत्ति के दौरान महिलाओं को स्पष्ट और स्नेहपूर्ण मार्गदर्शन देती हैं।',
    },
    awards: ['Compassionate Care Award, Deccan Women’s Health Network (fictional), 2023'],
  },
  {
    id: 'd12', name: 'Dr. Ritu Malhotra', gender: 'female', spec: 'gynecology', sub: 'Adolescent and menstrual health',
    hospitalId: 'h6', exp: 10, fee: 850, videoFee: 650, rating: 4.6, reviews: 219, schedule: 'mornings', slot: 20,
    instant: true, joinedDaysAgo: 450,
    portrait: { skin: 2, hair: 'ponytail', hairColor: 'brown', facialHair: 'none', glasses: true, bg: 'purple' },
    focus: {
      en: 'She is a trusted doctor for young women with period problems and hormonal concerns.',
      hi: 'मासिक धर्म की समस्याओं और हार्मोन से जुड़ी चिंताओं वाली युवतियों के लिए वे भरोसेमंद डॉक्टर हैं।',
    },
  },
  {
    id: 'd13', name: 'Dr. Amit Banerjee', gender: 'male', spec: 'neurology', sub: 'Headache and epilepsy',
    hospitalId: 'h4', exp: 19, fee: 1400, videoFee: 1000, rating: 4.7, reviews: 302, schedule: 'alternate', slot: 30,
    instant: false, blocked: [4, 5], joinedDaysAgo: 690,
    portrait: { skin: 2, hair: 'side-part', hairColor: 'grey', facialHair: 'none', glasses: true, bg: 'blue' },
    focus: {
      en: 'He specialises in migraine, epilepsy and other long-term nerve conditions.',
      hi: 'वे माइग्रेन, मिर्गी और नसों से जुड़ी अन्य लंबी बीमारियों के विशेषज्ञ हैं।',
    },
    extraLanguages: ['Bengali'],
  },
  {
    id: 'd14', name: 'Dr. Harpreet Singh', gender: 'male', spec: 'neurology', sub: 'Stroke and movement disorders',
    hospitalId: 'h9', exp: 15, fee: 1300, videoFee: 950, rating: 4.6, reviews: 207, schedule: 'midday', slot: 30,
    instant: true, joinedDaysAgo: 560,
    portrait: { skin: 3, hair: 'turban', hairColor: 'black', facialHair: 'beard', glasses: false, bg: 'amber' },
    focus: {
      en: 'He guides stroke survivors and their families through recovery and rehabilitation.',
      hi: 'वे स्ट्रोक से उबर रहे लोगों और उनके परिवारों को रिकवरी और पुनर्वास में मार्गदर्शन देते हैं।',
    },
    extraLanguages: ['Punjabi'],
  },
  {
    id: 'd15', name: 'Dr. Lakshmi Subramanian', gender: 'female', spec: 'ent', sub: 'Sinus and allergy',
    hospitalId: 'h10', exp: 17, fee: 600, videoFee: 450, rating: 4.7, reviews: 276, schedule: 'fullWeek', slot: 15,
    instant: true, joinedDaysAgo: 740,
    portrait: { skin: 5, hair: 'bun', hairColor: 'grey', facialHair: 'none', glasses: true, bindi: true, bg: 'green' },
    focus: {
      en: 'She treats long-standing sinus trouble, ear infections and voice problems.',
      hi: 'वे पुरानी साइनस की परेशानी, कान के संक्रमण और आवाज़ की समस्याओं का इलाज करती हैं।',
    },
  },
  {
    id: 'd16', name: 'Dr. Rohit Patil', gender: 'male', spec: 'ent', sub: 'Hearing and balance',
    hospitalId: 'h9', exp: 6, fee: 550, videoFee: 400, rating: 4.3, reviews: 88, schedule: 'evenings', slot: 15,
    instant: true, joinedDaysAgo: 240,
    portrait: { skin: 3, hair: 'curly', hairColor: 'black', facialHair: 'stubble', glasses: false, bg: 'teal' },
    focus: {
      en: 'He helps patients with hearing loss, ringing in the ears and vertigo.',
      hi: 'वे सुनने में कमी, कानों में घंटी बजने और चक्कर की समस्या वाले मरीज़ों की मदद करते हैं।',
    },
  },
  {
    id: 'd17', name: 'Dr. Deepa Hegde', gender: 'female', spec: 'ophthalmology', sub: 'Cataract and refractive surgery',
    hospitalId: 'h3', exp: 20, fee: 700, rating: 4.9, reviews: 563, schedule: 'mornings', slot: 15,
    instant: true, featured: true, joinedDaysAgo: 830,
    portrait: { skin: 3, hair: 'bob', hairColor: 'black', facialHair: 'none', glasses: true, bg: 'teal' },
    focus: {
      en: 'She has performed thousands of cataract procedures and explains every step clearly.',
      hi: 'उन्होंने हज़ारों मोतियाबिंद प्रक्रियाएँ की हैं और हर कदम साफ़-साफ़ समझाती हैं।',
    },
    awards: ['Vision Champion Award, South India Eye Care Collective (fictional), 2020'],
  },
  {
    id: 'd18', name: 'Dr. Sameer Khanna', gender: 'male', spec: 'ophthalmology', sub: 'Glaucoma and retina',
    hospitalId: 'h7', exp: 9, fee: 600, videoFee: 450, rating: 4.4, reviews: 121, schedule: 'midday', slot: 20,
    instant: false, joinedDaysAgo: 390,
    portrait: { skin: 2, hair: 'short', hairColor: 'dark-brown', facialHair: 'stubble', glasses: true, bg: 'navy' },
    focus: {
      en: 'He screens for glaucoma and diabetic eye disease, so problems are caught early.',
      hi: 'वे ग्लूकोमा और डायबिटीज़ से होने वाली आँखों की बीमारी की जाँच करते हैं, ताकि समस्या जल्दी पकड़ में आए।',
    },
    extraLanguages: ['Punjabi'],
  },
  {
    id: 'd19', name: 'Dr. Shalini Verma', gender: 'female', spec: 'psychiatry', sub: 'Anxiety and mood disorders',
    hospitalId: 'h1', exp: 12, fee: 1200, videoFee: 1000, rating: 4.8, reviews: 289, schedule: 'midday', slot: 30,
    instant: true, joinedDaysAgo: 600,
    portrait: { skin: 2, hair: 'long', hairColor: 'brown', facialHair: 'none', glasses: true, bg: 'purple' },
    focus: {
      en: 'She offers a warm, non-judgemental space for people dealing with anxiety, low mood and stress.',
      hi: 'घबराहट, उदासी और तनाव से जूझ रहे लोगों के लिए वे एक स्नेहपूर्ण और बिना आलोचना वाला माहौल देती हैं।',
    },
  },
  {
    id: 'd20', name: 'Dr. Imran Shaikh', gender: 'male', spec: 'psychiatry', sub: 'Sleep and addiction medicine',
    hospitalId: 'h4', exp: 14, fee: 1100, videoFee: 900, rating: 4.5, reviews: 164, schedule: 'evenings', slot: 30,
    instant: false, joinedDaysAgo: 470,
    portrait: { skin: 4, hair: 'short', hairColor: 'black', facialHair: 'beard', glasses: false, bg: 'green' },
    focus: {
      en: 'He helps people sleep better and recover from alcohol and tobacco dependence.',
      hi: 'वे लोगों को बेहतर नींद लेने और शराब तथा तंबाकू की लत से उबरने में मदद करते हैं।',
    },
    extraLanguages: ['Urdu'],
  },
  {
    id: 'd21', name: 'Dr. Neha Agarwal', gender: 'female', spec: 'dentistry', sub: 'Root canal and restorative dentistry',
    hospitalId: 'h4', exp: 8, fee: 400, rating: 4.6, reviews: 233, schedule: 'fullWeek', slot: 30,
    instant: true, joinedDaysAgo: 350,
    portrait: { skin: 2, hair: 'ponytail', hairColor: 'dark-brown', facialHair: 'none', glasses: false, bg: 'blue' },
    focus: {
      en: 'Patients who fear the dentist say her gentle, step-by-step approach puts them at ease.',
      hi: 'जिन मरीज़ों को दाँतों के डॉक्टर से डर लगता है, वे कहते हैं कि उनका सौम्य, धीरे-धीरे समझाने वाला तरीक़ा उन्हें सहज कर देता है।',
    },
  },
  {
    id: 'd22', name: 'Dr. Karthik Raman', gender: 'male', spec: 'dentistry', sub: 'Gum care and implants',
    hospitalId: 'h10', exp: 5, fee: 300, rating: 4.2, reviews: 47, schedule: 'evenings', slot: 30,
    instant: false, joinedDaysAgo: 150,
    portrait: { skin: 5, hair: 'curly', hairColor: 'black', facialHair: 'moustache', glasses: false, bg: 'amber' },
    focus: {
      en: 'He focuses on gum health, cleanings and long-lasting tooth replacements.',
      hi: 'वे मसूड़ों के स्वास्थ्य, सफ़ाई और लंबे समय तक चलने वाले दाँतों के विकल्पों पर ध्यान देते हैं।',
    },
  },
  {
    id: 'd23', name: 'Dr. Naveen Chaturvedi', gender: 'male', spec: 'gastroenterology', sub: 'Liver and digestive health',
    hospitalId: 'h6', exp: 21, fee: 1000, videoFee: 800, rating: 4.7, reviews: 344, schedule: 'alternate', slot: 20,
    instant: true, blocked: [3], joinedDaysAgo: 810,
    portrait: { skin: 3, hair: 'bald', hairColor: 'white', facialHair: 'none', glasses: true, bg: 'green' },
    focus: {
      en: 'He treats acidity, fatty liver and bowel problems, with a strong focus on diet.',
      hi: 'वे एसिडिटी, फ़ैटी लिवर और आँतों की समस्याओं का इलाज करते हैं और खान-पान पर ख़ास ज़ोर देते हैं।',
    },
    awards: ['Distinguished Clinician, North India Digestive Health Forum (fictional), 2018'],
  },
  {
    id: 'd24', name: 'Dr. Ayesha Siddiqui', gender: 'female', spec: 'gastroenterology', sub: 'IBS and gut health',
    hospitalId: 'h8', exp: 10, fee: 950, videoFee: 750, rating: 4.6, reviews: 198, schedule: 'mornings', slot: 20,
    instant: true, joinedDaysAgo: 430,
    portrait: { skin: 3, hair: 'hijab', hairColor: 'black', facialHair: 'none', glasses: false, bg: 'teal' },
    focus: {
      en: 'She helps people with bloating, IBS and food intolerances find what works for them.',
      hi: 'वे पेट फूलने, आईबीएस और खाने से जुड़ी असहिष्णुता वाले लोगों को अपने लिए सही उपाय ढूँढने में मदद करती हैं।',
    },
  },
  // ---- Pending applications (awaiting admin approval) --------------------------
  {
    id: 'd25', name: 'Dr. Varun Saxena', gender: 'male', spec: 'general-physician', sub: 'Internal medicine',
    hospitalId: 'h7', exp: 4, fee: 350, videoFee: 300, rating: 4.1, reviews: 40, schedule: 'fullWeek', slot: 15,
    instant: false, status: 'pending', joinedDaysAgo: 3,
    portrait: { skin: 2, hair: 'buzz', hairColor: 'black', facialHair: 'none', glasses: false, bg: 'blue' },
    focus: {
      en: 'He is interested in preventive care and managing common long-term conditions.',
      hi: 'उनकी रुचि रोकथाम वाली देखभाल और आम लंबी बीमारियों के प्रबंधन में है।',
    },
  },
  {
    id: 'd26', name: 'Dr. Isha Rawat', gender: 'female', spec: 'pediatrics', sub: 'Adolescent health',
    hospitalId: 'h10', exp: 6, fee: 550, videoFee: 400, rating: 4.2, reviews: 52, schedule: 'mornings', slot: 20,
    instant: false, status: 'pending', joinedDaysAgo: 1,
    portrait: { skin: 2, hair: 'long', hairColor: 'black', facialHair: 'none', glasses: true, bg: 'amber' },
    focus: {
      en: 'She works with teenagers on growth, nutrition and emotional well-being.',
      hi: 'वे किशोरों के साथ विकास, पोषण और भावनात्मक स्वास्थ्य पर काम करती हैं।',
    },
  },
];

// ---- Builder -------------------------------------------------------------------

function rotate<T>(list: T[], by: number, count: number): T[] {
  return Array.from({ length: Math.min(count, list.length) }, (_, i) => list[(i + by) % list.length]);
}

function buildDoctor(input: DoctorInput, index: number): Doctor {
  const tpl = SPEC[input.spec];
  const hospital = HOSPITAL_INFO[input.hospitalId];
  const year = currentYear();
  const mbbsYear = year - input.exp - 3;
  const pgYear = year - input.exp;
  const modes: ConsultMode[] = input.videoFee ? ['in-person', 'video'] : ['in-person'];
  const firstName = input.name.replace(/^Dr\.\s*/, '');
  const pronounEn = input.gender === 'female' ? 'She' : 'He';
  const pending = input.status === 'pending';

  const experience: ExperienceItem[] = [
    {
      role: `Senior Consultant, ${tpl.specialist.en.replace(/^./, (c) => c.toUpperCase())}`,
      place: hospital.name,
      from: year - Math.min(input.exp, 2 + (index % 6)),
    },
  ];
  if (pgYear < experience[0].from) {
    experience.push({
      role: 'Consultant',
      place: ['Lakeside Community Hospital', 'Meadowbrook Clinic', 'Silverline Health Centre', 'Bluebell Hospital'][index % 4],
      from: pgYear,
      to: experience[0].from,
    });
  }

  return {
    id: input.id,
    userId: `u-${input.id}`,
    name: input.name,
    gender: input.gender,
    specializationId: input.spec,
    subSpecialty: input.sub,
    qualifications: ['MBBS', tpl.degree],
    registrationNo: `DEMO-${hospital.state}-${mbbsYear}-${String(41000 + index * 1373).slice(0, 5)}`,
    experienceYears: input.exp,
    languages: [...new Set([...hospital.languages, ...(input.extraLanguages ?? [])])],
    hospitalId: input.hospitalId,
    fee: input.fee,
    videoFee: input.videoFee,
    modes,
    // Pending applicants have not seen patients on MediEase yet.
    rating: pending ? 0 : input.rating,
    reviewCount: pending ? 0 : input.reviews,
    patientsServed: pending ? 0 : input.reviews * 9 + input.exp * 40,
    bio: {
      en: `${firstName} is a ${tpl.specialist.en} with ${input.exp} years of experience, consulting at ${hospital.name}. ${input.focus.en} ${pronounEn} believes good care starts with listening.`,
      hi: `${firstName} ${input.exp} वर्षों के अनुभव वाले/वाली ${tpl.specialist.hi} हैं और ${hospital.name} में परामर्श देते/देती हैं। ${input.focus.hi}`
        .replace('वाले/वाली', input.gender === 'female' ? 'वाली' : 'वाले')
        .replace('देते/देती', input.gender === 'female' ? 'देती' : 'देते'),
    },
    expertise: rotate(tpl.expertise, index, 5),
    services: rotate(tpl.services, index, 4),
    education: [
      { degree: 'MBBS', institute: MBBS_SCHOOLS[index % MBBS_SCHOOLS.length], year: mbbsYear },
      { degree: tpl.degree, institute: PG_SCHOOLS[index % PG_SCHOOLS.length], year: pgYear },
    ],
    experience,
    awards: input.awards ?? [],
    // Each doctor gets an independent copy so edits never leak between doctors.
    schedule: JSON.parse(JSON.stringify(SCHEDULES[input.schedule])) as WeeklySchedule,
    slotMinutes: input.slot,
    blockedDates: (input.blocked ?? []).map((o) => day(o)),
    instantBooking: input.instant,
    acceptingNewPatients: input.accepting ?? true,
    status: input.status ?? 'active',
    joinedAt: day(-input.joinedDaysAgo),
    portrait: input.portrait,
    featured: input.featured,
  };
}

export function createDoctors(): Doctor[] {
  return DOCTORS.map(buildDoctor);
}
