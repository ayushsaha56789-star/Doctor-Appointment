import { registerDict } from '@core/i18n/i18n.service';

/** Onboarding: welcome screen, spotlight tour and its toasts. */
registerDict({
  // Shared labels
  'tour.label': ['Product tour', 'ऐप टूर'],
  'tour.progress': ['{n} of {total}', '{total} में से {n}'],
  'tour.stepOf': ['Step {n} of {total}', '{total} में से चरण {n}'],
  'tour.next': ['Next', 'आगे'],
  'tour.prev': ['Back', 'पीछे'],
  'tour.finish': ['Finish', 'पूरा करें'],
  'tour.skip': ['Skip tour', 'टूर छोड़ें'],
  'tour.locating': ['Getting the next step ready…', 'अगला चरण तैयार हो रहा है…'],

  // Welcome screen (new patients)
  'tour.welcome.title': ['Welcome to MediEase, {name}!', 'MediEase में आपका स्वागत है, {name}!'],
  'tour.welcome.titleAnon': ['Welcome to MediEase!', 'MediEase में आपका स्वागत है!'],
  'tour.welcome.lead': [
    'Everything for your care, in one place. Here is what you can do:',
    'आपकी देखभाल से जुड़ी हर चीज़, एक ही जगह पर। आप यहां ये कर सकते हैं:',
  ],
  'tour.welcome.point.find': ['Find doctors by specialty or language', 'विशेषज्ञता या भाषा के आधार पर डॉक्टर खोजें'],
  'tour.welcome.point.book': ['Book clinic or video visits in a few taps', 'कुछ ही टैप में क्लिनिक या वीडियो विज़िट बुक करें'],
  'tour.welcome.point.records': [
    'Keep prescriptions and reports together in one place (demo: stored only in this browser)',
    'पर्चे और रिपोर्ट एक ही जगह रखें (डेमो: सिर्फ़ इसी ब्राउज़र में)',
  ],
  'tour.welcome.point.records@server': [
    'Keep prescriptions and reports together in one place (demo: use sample documents only)',
    'पर्चे और रिपोर्ट एक ही जगह रखें (डेमो: सिर्फ़ सैंपल दस्तावेज़ इस्तेमाल करें)',
  ],
  'tour.welcome.time': ['The tour takes under a minute.', 'टूर में एक मिनट से भी कम समय लगता है।'],
  'tour.welcome.start': ['Take a quick tour', 'छोटा-सा टूर देखें'],
  'tour.welcome.later': ['Maybe later', 'बाद में'],

  // Toasts
  'tour.toast.done.title': ["You're all set", 'आप तैयार हैं'],
  'tour.toast.again': [
    'Take the tour again any time from Help or MediAssist.',
    'टूर कभी भी सहायता पेज या MediAssist से दोबारा शुरू करें।',
  ],
  'tour.toast.skipped.title': ['Tour closed', 'टूर बंद हो गया'],
  'tour.toast.later.title': ['No problem', 'कोई बात नहीं'],
  'tour.toast.roles.title': ['The tour is for patients', 'यह टूर मरीज़ों के लिए है'],
  'tour.toast.roles.text': [
    'It shows how to find doctors and book visits.',
    'इसमें डॉक्टर खोजने और विज़िट बुक करने का तरीका दिखाया जाता है।',
  ],

  // Shown when none of the highlighted parts are on screen
  'tour.overview.title': ["Here's what you can do", 'आप ये सब कर सकते हैं'],
  'tour.overview.text': ['A quick look at the main features of MediEase.', 'MediEase की मुख्य सुविधाओं पर एक नज़र।'],
  'tour.overview.done': ['Got it', 'ठीक है'],

  // Steps
  'tour.step.search.title': ['Search for a doctor', 'डॉक्टर खोजें'],
  'tour.step.search.text': [
    'Search by name or specialty, then narrow the list by fee, rating or language.',
    'नाम या विशेषज्ञता से खोजें, फिर फ़ीस, रेटिंग या भाषा से सूची छोटी करें।',
  ],
  'tour.step.search.guestText': [
    "Type a doctor's name or a specialty to see who's available.",
    'डॉक्टर का नाम या विशेषज्ञता लिखें और देखें कि कौन उपलब्ध है।',
  ],
  'tour.step.card.title': ['Compare at a glance', 'एक नज़र में तुलना करें'],
  'tour.step.card.text': [
    "Each card shows the doctor's specialty, rating, fee and experience.",
    'हर कार्ड पर डॉक्टर की विशेषज्ञता, रेटिंग, फ़ीस और अनुभव दिखता है।',
  ],
  'tour.step.book.title': ['Book in a few taps', 'कुछ ही टैप में बुक करें'],
  'tour.step.book.text': [
    'Pick a time, choose a clinic or video visit, and confirm.',
    'समय चुनें, क्लिनिक या वीडियो विज़िट चुनें और पुष्टि करें।',
  ],
  'tour.step.book.guestText': [
    "Pick a time and confirm. We'll ask you to sign in or create an account first.",
    'समय चुनें और पुष्टि करें। उससे पहले आपको साइन इन करना होगा या खाता बनाना होगा।',
  ],
  'tour.step.appointments.title': ['Your appointments', 'आपकी अपॉइंटमेंट'],
  'tour.step.appointments.text': [
    'See upcoming visits, reschedule or cancel, and join video consultations.',
    'आने वाली विज़िट देखें, समय बदलें या रद्द करें, और वीडियो परामर्श से जुड़ें।',
  ],
  'tour.step.records.title': ['Medical records', 'मेडिकल रिकॉर्ड'],
  'tour.step.records.text': [
    'Prescriptions, lab reports and visit notes are kept here, ready when you need them.',
    'पर्चे, लैब रिपोर्ट और विज़िट नोट्स यहां सहेजे रहते हैं, जब चाहें तब देखें।',
  ],
  'tour.step.assistant.title': ['Ask MediAssist', 'MediAssist से पूछें'],
  'tour.step.assistant.text': [
    'Have a question? MediAssist helps you find the right doctor and get around the app, in English or Hindi.',
    'कोई सवाल है? MediAssist सही डॉक्टर खोजने और ऐप चलाने में मदद करता है, हिंदी या अंग्रेज़ी में।',
  ],
});
