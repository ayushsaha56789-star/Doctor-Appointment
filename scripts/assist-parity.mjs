// Runs the app's MediAssist engine over a fixed corpus and writes its replies to
// backend/src/test/resources/assist/parity.json. The backend's AssistParityTest checks that the
// server's port (com.mediease.assist) gives the same replies.
//
// Run from the repository root after changing either engine:  node scripts/assist-parity.mjs
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'backend/src/test/resources/assist/parity.json');

const bundle = await build({
  stdin: {
    contents: `export { RuleBasedAssistant } from './src/app/features/ai-assistant/engine/rule-based-assistant';
               export { S } from './src/app/features/ai-assistant/engine/knowledge';`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  tsconfig: join(root, 'tsconfig.json'),
  write: false,
  logLevel: 'warning',
});
const tmp = join(root, 'node_modules/.cache/assist-parity/engine.mjs');
mkdirSync(dirname(tmp), { recursive: true });
writeFileSync(tmp, bundle.outputFiles[0].text);
const { RuleBasedAssistant, S } = await import(pathToFileURL(tmp).href);
const engine = new RuleBasedAssistant();

// Facts as the server builds them. Labels are plain strings here; the Java test uses them for
// both languages.
const visit = (id, doctorName, specialization, dateLabel, timeLabel, mode, status) =>
  ({ id, doctorName, specialization, dateLabel, timeLabel, mode, status });
const CONTEXTS = [
  { role: 'guest' },
  { role: 'patient', userName: 'Kavya' },
  { role: 'patient', userName: 'Kavya', facts: { unreadNotifications: 0, upcomingAppointments: [] } },
  {
    role: 'patient',
    userName: 'Kavya',
    facts: {
      unreadNotifications: 3,
      upcomingAppointments: [
        visit('apt-1', 'Ananya Rao', 'Dermatology', 'Tomorrow', '10:30 AM', 'video', 'confirmed'),
        visit('apt-2', 'Dr. Vikram Shah', 'Cardiology', 'Fri, 18 Dec', '4:15 PM', 'in-person', 'pending'),
        visit('apt-3', 'Meera Iyer', 'Pediatrics', 'Mon, 21 Dec', '9:00 AM', 'in-person', 'confirmed'),
        visit('apt-4', 'Rohan Das', 'Dentistry', 'Wed, 23 Dec', '11:00 AM', 'video', 'pending'),
      ],
      nextDose: { medicine: 'Metformin 500 mg', timeLabel: '8:00 PM' },
    },
  },
  {
    role: 'patient',
    facts: {
      unreadNotifications: 1,
      upcomingAppointments: [visit('apt-5', 'Ananya Rao', 'Dermatology', 'Today', '6:00 PM', 'in-person', 'pending')],
      nextDose: { medicine: 'Vitamin D', timeLabel: '9:00 AM' },
    },
  },
  {
    role: 'patient',
    userName: 'Kavya',
    facts: {
      unreadNotifications: 0,
      upcomingAppointments: [visit('apt-6', 'Ananya Rao', 'Dermatology', 'Today', '6:00 PM', 'in-person', 'confirmed')],
    },
  },
  { role: 'doctor', userName: 'Arjun' },
  { role: 'doctor', userName: 'Arjun', facts: { unreadNotifications: 1, todaysAppointments: 3, pendingRequests: 2 } },
  { role: 'doctor', facts: { unreadNotifications: 0, todaysAppointments: 1, pendingRequests: 1 } },
  { role: 'doctor', userName: 'Arjun', facts: { unreadNotifications: 0, todaysAppointments: 0, pendingRequests: 0 } },
  { role: 'admin', userName: 'Neha' },
  { role: 'admin', userName: 'Neha', facts: { unreadNotifications: 4, pendingDoctorApprovals: 2 } },
  { role: 'admin', facts: { unreadNotifications: 0, pendingDoctorApprovals: 1 } },
  { role: 'admin', userName: 'Neha', facts: { unreadNotifications: 0, pendingDoctorApprovals: 0 } },
];

const chips = Object.values(S).flatMap((t) => [t.en, t.hi]);
const MESSAGES = [
  ...chips,
  // How-to questions.
  'how do i book a doctor', 'book appointment for my mother', 'I want to reschedule my appointment', 'cancel my booking',
  'booked by accident how do i cancel', 'will I get a refund if I cancel late', 'how do I pay', 'is the payment real?',
  'video call kaise kare', 'how do I join the video call', 'upload my blood test report', 'where are my prescriptions',
  'remind me to take my medicine', 'add my father to my family', 'where can I see my appointments', 'my booking is still pending',
  'how do I contact the doctor', 'doctor profile and fees', 'find a hospital near me', 'I forgot my password', "I can't login",
  'how do I edit my profile', 'how do notifications work', 'take the tour', 'make the text bigger', 'turn on dark mode',
  'change language to hindi', 'how do i contact support', "I'm a doctor, how do I join MediEase?", 'collapse the sidebar',
  'emergency contact', 'can I take a video consultation', 'Dr. ki fees kitni hai', "what's the refund policy", 'HOW DO I BOOK???',
  'follow up appointment', 'demo password', 'how many appointments do I have', 'kya mera data safe hai',
  // Doctor and admin work.
  'how do I block a day off', 'write a prescription', 'my patients list', 'schedule a follow up for a patient', 'my reviews',
  'start the consultation', 'accept the request', 'approve a doctor', 'add a specialization', 'show reports', 'activity log',
  'suspend a user', 'remove a fake review', 'manage users',
  // Symptoms, specialists and safety.
  "I have chest pain and can't breathe", 'I want to kill myself', 'what disease do I have', 'which medicine should I take for fever',
  'can I take paracetamol', 'should I stop my blood pressure tablets', 'I have a skin rash', 'my child has a rash',
  'my child has a toothache', 'heartburn after meals', 'skin doctor', 'skin doctor for my rash on video', 'knee pain for weeks',
  'I feel anxious all the time', 'pregnancy blood test', 'headache and dizziness', 'my eye is red and itchy', 'cardiologist online',
  'mujhe bukhar hai', 'सिर में दर्द है', 'पेट में दर्द हो रहा है', 'high fever and stiff neck', 'dentist', 'back pain video consultation',
  'गर्भावस्था में डॉक्टर', 'बच्चे को खांसी है', 'meri aankh mein dard', 'diabetes doctor',
  // Personal facts.
  'when is my next appointment', 'do I have any appointments tomorrow', 'next dose', 'when is my medicine due',
  'how many appointments today', 'any pending requests', 'how many doctors pending approval', 'unread notifications',
  'मेरी अगली अपॉइंटमेंट कब है', 'agli dawa kab hai', 'आज कितने मरीज़ हैं', 'कोई नई सूचना', 'next patient',
  // Small talk and odd input.
  'hi', 'hello there', 'namaste', 'नमस्ते', 'thanks', 'धन्यवाद', 'bye', 'how are you', 'what can you do', 'help', 'ok', 'हां',
  'who are you', 'are you a real doctor', 'आप कौन हैं', '', '   ', 'asdfgh qwerty', 'hiiii!!!', 'Good morning', '??',
  // Letters the two regex engines read differently, and runs of combining marks.
  'having a ſeizure', 'ſtomach pain', 'hİgh BP', 'İ have a fever', '́'.repeat(500), 'ु'.repeat(500),
  'chest́́́́ pain', 'क' + 'ु'.repeat(80) + ' सिर में दर्द', 'book ' + '́'.repeat(200) + ' a doctor',
];

// The server words these replies for itself (its data lives on the server, not in the browser, and
// it never shows the demo password), so only their intent and severity are compared.
const REWORDED = ['demo.accounts', 'privacy.data', 'records.how', 'account.help', 'video.how', 'doctor.consultation'];
const trim = (reply) => (REWORDED.includes(reply.intent) ? { intent: reply.intent, severity: reply.severity } : reply);

// Unique replies are stored once; each case points at its reply.
const replies = [];
const index = new Map();
const ref = (value) => {
  const key = JSON.stringify(value);
  if (!index.has(key)) {
    index.set(key, replies.length);
    replies.push(value);
  }
  return index.get(key);
};

const greetings = [];
const cases = [];
CONTEXTS.forEach((base, c) => {
  for (const lang of ['en', 'hi']) {
    const ctx = { ...base, lang };
    greetings.push({ context: c, lang, greeting: ref(engine.greeting(ctx)), quickActions: ref(engine.quickActions(ctx)) });
    MESSAGES.forEach((message, m) => cases.push([c, lang, m, ref(trim(engine.reply(message, ctx)))]));
  }
});

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ provider: engine.id, reworded: REWORDED, contexts: CONTEXTS, messages: MESSAGES, greetings, cases, replies }) + '\n');
console.log(`${cases.length} cases, ${replies.length} distinct replies -> ${out.slice(root.length + 1)}`);
