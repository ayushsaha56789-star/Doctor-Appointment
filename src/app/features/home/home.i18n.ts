import { registerDict } from '@core/i18n/i18n.service';

/** Homepage text. Numbers from POLICIES are passed in as {params}. */
registerDict({
  // Hero
  'home.hero.eyebrow': ['Verified doctors · Book in minutes', 'सत्यापित डॉक्टर · मिनटों में बुकिंग'],
  'home.hero.title1': ['Your Health,', 'आपकी सेहत,'],
  'home.hero.title2': ['Our Priority.', 'हमारी प्राथमिकता।'],
  'home.hero.subtitle': [
    'Find the right doctor near you, book an in-clinic or video visit, and keep prescriptions, reports and reminders for the whole family in one place.',
    'अपने आस-पास सही डॉक्टर ढूँढें, क्लिनिक या वीडियो विज़िट बुक करें, और पूरे परिवार के पर्चे, रिपोर्ट और रिमाइंडर एक ही जगह रखें।',
  ],
  'home.search.label': ['Search for doctors', 'डॉक्टर खोजें'],
  'home.search.q': ['Doctor or keyword', 'डॉक्टर या कीवर्ड'],
  'home.search.qPlaceholder': ['Name, condition or clinic', 'नाम, समस्या या क्लिनिक'],
  'home.search.spec': ['Specialization', 'विशेषज्ञता'],
  'home.search.anySpec': ['All specializations', 'सभी विशेषज्ञताएँ'],
  'home.search.city': ['Location', 'जगह'],
  'home.search.anyCity': ['All cities', 'सभी शहर'],
  'home.search.submit': ['Search', 'खोजें'],
  'home.search.popular': ['Popular:', 'लोकप्रिय:'],
  'home.chip.fever': ['Fever', 'बुखार'],
  'home.chip.acne': ['Acne', 'मुहाँसे'],
  'home.chip.backPain': ['Back pain', 'कमर दर्द'],
  'home.chip.vaccines': ['Vaccinations', 'टीकाकरण'],
  'home.chip.anxiety': ['Anxiety', 'घबराहट'],
  'home.chip.toothache': ['Toothache', 'दाँत दर्द'],
  'home.chip.video': ['Video consult', 'वीडियो परामर्श'],

  // Stats
  'home.stats.label': ['MediEase in numbers', 'आँकड़ों में MediEase'],
  'home.stats.doctors': ['Verified doctors', 'सत्यापित डॉक्टर'],
  'home.stats.specs': ['Specializations', 'विशेषज्ञताएँ'],
  'home.stats.cities': ['Cities', 'शहर'],
  'home.stats.rating': ['Average rating', 'औसत रेटिंग'],

  // Hero visual (decorative)
  'home.visual.nextSlot': ['Next slot', 'अगला स्लॉट'],
  'home.visual.noSlot': ['Slots open soon', 'स्लॉट जल्द खुलेंगे'],
  'home.visual.video': ['Video consult', 'वीडियो परामर्श'],
  'home.visual.videoHint': ['From home', 'घर बैठे'],
  'home.visual.confirmed': ['Booking confirmed', 'बुकिंग कन्फ़र्म'],
  'home.visual.reminder': ['Reminder set', 'रिमाइंडर सेट'],
  'home.visual.patients': ['{n}+ patients', '{n}+ मरीज़'],
  'home.visual.experience': ['{n} yrs exp.', '{n} वर्ष अनुभव'],

  // Specializations
  'home.specs.eyebrow': ['Specializations', 'विशेषज्ञताएँ'],
  'home.specs.title': ['Care for every need', 'हर ज़रूरत के लिए देखभाल'],
  'home.specs.lead': [
    'From a fever to a follow-up with a specialist, choose the right kind of doctor in one tap.',
    'बुखार से लेकर विशेषज्ञ के फ़ॉलो-अप तक, एक टैप में सही डॉक्टर चुनें।',
  ],
  'home.specs.count': ['{n} doctors', '{n} डॉक्टर'],
  'home.specs.countOne': ['1 doctor', '1 डॉक्टर'],
  'home.specs.countNone': ['Coming soon', 'जल्द आ रहे हैं'],
  'home.specs.all': ['All specializations', 'सभी विशेषज्ञताएँ'],
  'home.specs.find': ['Find {name}', '{name} खोजें'],

  // Top doctors
  'home.doctors.eyebrow': ['Top-rated doctors', 'टॉप रेटेड डॉक्टर'],
  'home.doctors.title': ['Doctors patients love', 'जिन डॉक्टरों पर मरीज़ भरोसा करते हैं'],
  'home.doctors.lead': [
    'Experienced, well-reviewed doctors with open slots this week.',
    'अनुभवी और अच्छी समीक्षा वाले डॉक्टर, जिनके इस हफ़्ते स्लॉट खाली हैं।',
  ],
  'home.doctors.all': ['View all doctors', 'सभी डॉक्टर देखें'],

  // How it works
  'home.how.eyebrow': ['How it works', 'यह कैसे काम करता है'],
  'home.how.title': ['Book a visit in four easy steps', 'चार आसान चरणों में विज़िट बुक करें'],
  'home.how.s1.title': ['Search', 'खोजें'],
  'home.how.s1.text': [
    'Look up a doctor by name, specialization, condition or city.',
    'नाम, विशेषज्ञता, समस्या या शहर से डॉक्टर ढूँढें।',
  ],
  'home.how.s2.title': ['Pick a time', 'समय चुनें'],
  'home.how.s2.text': [
    'Compare fees, reviews and live slots, up to {days} days ahead.',
    'फ़ीस, समीक्षाएँ और खाली स्लॉट देखें, {days} दिन आगे तक।',
  ],
  'home.how.s3.title': ['Confirm', 'पक्का करें'],
  'home.how.s3.text': [
    'Choose in-clinic or video, then pay online (simulated) or at the clinic.',
    'क्लिनिक या वीडियो चुनें, फिर ऑनलाइन (सिम्युलेटेड) या क्लिनिक पर भुगतान करें।',
  ],
  'home.how.s4.title': ['Consult & follow up', 'परामर्श और फ़ॉलो-अप'],
  'home.how.s4.text': [
    'Meet your doctor, get a digital prescription and set medicine reminders.',
    'डॉक्टर से मिलें, डिजिटल पर्चा पाएँ और दवा के रिमाइंडर लगाएँ।',
  ],
  'home.how.step': ['Step {n}', 'चरण {n}'],
  'home.how.cta': ['Start with a search', 'खोज से शुरुआत करें'],

  // Why choose us
  'home.why.eyebrow': ['Why MediEase', 'MediEase क्यों'],
  'home.why.title': ['Healthcare that respects your time', 'ऐसी स्वास्थ्य सेवा जो आपके समय की क़द्र करे'],
  'home.why.lead': [
    'Clear fees, flexible bookings and a calm, simple app that works for every member of the family.',
    'साफ़ फ़ीस, लचीली बुकिंग और एक आसान ऐप, जो परिवार के हर सदस्य के लिए काम करे।',
  ],
  'home.why.verified.title': ['Verified profiles', 'सत्यापित प्रोफ़ाइल'],
  'home.why.verified.text': [
    'Every doctor is reviewed by our admin team before patients can book them.',
    'मरीज़ों के बुक करने से पहले हर डॉक्टर की जाँच हमारी एडमिन टीम करती है।',
  ],
  'home.why.fees.title': ['Clear fees', 'साफ़ फ़ीस'],
  'home.why.fees.text': [
    'See the consultation fee upfront, plus a flat ₹{fee} platform fee. No surprises.',
    'परामर्श फ़ीस पहले ही देखें, साथ में ₹{fee} की तय प्लेटफ़ॉर्म फ़ीस। कोई छिपा ख़र्च नहीं।',
  ],
  'home.why.reschedule.title': ['Flexible rescheduling', 'आसानी से समय बदलें'],
  'home.why.reschedule.text': [
    'Change your slot up to {n} times, until {h} hours before the visit.',
    'विज़िट से {h} घंटे पहले तक, {n} बार तक अपना स्लॉट बदलें।',
  ],
  'home.why.cancel.title': ['Free cancellation', 'मुफ़्त रद्दीकरण'],
  'home.why.cancel.text': [
    'Cancel at least {h} hours before for a full refund (simulated).',
    'कम से कम {h} घंटे पहले रद्द करें और पूरा रिफ़ंड पाएँ (सिम्युलेटेड)।',
  ],
  'home.why.lang.title': ['English and Hindi', 'हिंदी और अंग्रेज़ी'],
  'home.why.lang.text': [
    'Switch languages any time. Dates, times and fees follow your choice.',
    'कभी भी भाषा बदलें। तारीख, समय और फ़ीस आपकी पसंद के अनुसार दिखते हैं।',
  ],
  'home.why.access.title': ['Easy for everyone', 'सबके लिए आसान'],
  'home.why.access.text': [
    'Larger text, high contrast, simple mode and reduced motion, built in.',
    'बड़े अक्षर, हाई कंट्रास्ट, सरल मोड और कम एनिमेशन, सब पहले से मौजूद।',
  ],
  'home.why.point1': ['Doctors reply to requests within {h} hours', 'डॉक्टर {h} घंटे में अनुरोधों का जवाब देते हैं'],
  'home.why.point2': ['A declined request is refunded in full', 'अस्वीकार हुए अनुरोध का पूरा पैसा वापस'],
  'home.why.point3': ['Join video visits {n} minutes early', 'वीडियो विज़िट में {n} मिनट पहले जुड़ें'],

  // Services
  'home.services.eyebrow': ['Healthcare services', 'स्वास्थ्य सेवाएँ'],
  'home.services.title': ['Everything for your care, in one app', 'आपकी देखभाल का सब कुछ, एक ही ऐप में'],
  'home.services.video.title': ['Video consultations', 'वीडियो परामर्श'],
  'home.services.video.text': [
    'See a doctor from home. The call is simulated in this demo.',
    'घर बैठे डॉक्टर से मिलें। इस डेमो में कॉल सिम्युलेटेड है।',
  ],
  'home.services.video.text@server': [
    'See a doctor from home, in a video call inside the app. Calls aren’t recorded.',
    'घर बैठे, ऐप के अंदर वीडियो कॉल पर डॉक्टर से मिलें। कॉल रिकॉर्ड नहीं होती।',
  ],
  'home.services.clinic.title': ['In-clinic visits', 'क्लिनिक विज़िट'],
  'home.services.clinic.text': [
    'Book a time at a clinic or hospital near you and skip the queue.',
    'अपने पास के क्लिनिक या अस्पताल में समय बुक करें और लाइन से बचें।',
  ],
  'home.services.records.title': ['Health records', 'स्वास्थ्य रिकॉर्ड'],
  'home.services.records.text': [
    'Prescriptions, reports and visit notes for the family, kept together.',
    'परिवार के पर्चे, रिपोर्ट और विज़िट नोट्स, सब एक साथ।',
  ],
  'home.services.reminders.title': ['Medicine reminders', 'दवा रिमाइंडर'],
  'home.services.reminders.text': [
    'Never miss a dose or a follow-up. Reminders show inside the app.',
    'कोई खुराक या फ़ॉलो-अप न छूटे। रिमाइंडर ऐप के अंदर दिखते हैं।',
  ],
  'home.services.assist.title': ['MediAssist helper', 'MediAssist सहायक'],
  'home.services.assist.text': [
    'Ask how booking works or which specialist to see. It guides, it doesn’t diagnose.',
    'पूछें कि बुकिंग कैसे होती है या किस विशेषज्ञ को दिखाएँ। यह राह दिखाता है, बीमारी नहीं बताता।',
  ],
  'home.services.family.title': ['Family profiles', 'परिवार की प्रोफ़ाइल'],
  'home.services.family.text': [
    'Book for parents, children or your spouse, each with their own history.',
    'माता-पिता, बच्चों या जीवनसाथी के लिए बुक करें, हर किसी का अपना इतिहास।',
  ],
  'home.services.explore': ['Explore', 'देखें'],
  'home.services.ask': ['Ask MediAssist', 'MediAssist से पूछें'],

  // Testimonials
  'home.testimonials.eyebrow': ['Stories', 'अनुभव'],
  'home.testimonials.title': ['Loved by patients and doctors', 'मरीज़ों और डॉक्टरों की पसंद'],
  'home.testimonials.note': ['Sample stories from the demo.', 'डेमो की सैंपल कहानियाँ।'],
  'home.testimonials.pause': ['Pause scrolling stories', 'कहानियों का चलना रोकें'],
  'home.testimonials.play': ['Play scrolling stories', 'कहानियाँ फिर से चलाएँ'],
  'home.testimonials.region': ['What people say', 'लोग क्या कहते हैं'],

  // FAQ
  'home.faq.eyebrow': ['FAQ', 'सवाल-जवाब'],
  'home.faq.title': ['Questions, answered', 'आपके सवाल, हमारे जवाब'],
  'home.faq.lead': ['Quick answers about booking, payments and your data.', 'बुकिंग, भुगतान और आपके डेटा के बारे में झटपट जवाब।'],
  'home.faq.more': ['Still have questions?', 'अभी भी कोई सवाल है?'],
  'home.faq.moreText': [
    'Browse every answer in the Help Center, or raise a support ticket.',
    'सहायता केंद्र में सभी जवाब देखें, या सहायता टिकट बनाएँ।',
  ],
  'home.faq.help': ['Visit the Help Center', 'सहायता केंद्र पर जाएँ'],

  // CTA
  'home.cta.title': ['Your next appointment is a few taps away', 'आपकी अगली अपॉइंटमेंट बस कुछ टैप दूर है'],
  'home.cta.text': [
    'Create a free account to book visits, track appointments and keep your family’s health records together.',
    'विज़िट बुक करने, अपॉइंटमेंट पर नज़र रखने और परिवार के स्वास्थ्य रिकॉर्ड एक साथ रखने के लिए मुफ़्त खाता बनाएँ।',
  ],
  'home.cta.textIn': [
    'Pick up where you left off: your appointments, records and reminders are waiting.',
    'जहाँ छोड़ा था वहीं से शुरू करें: आपकी अपॉइंटमेंट, रिकॉर्ड और रिमाइंडर आपका इंतज़ार कर रहे हैं।',
  ],
  'home.cta.register': ['Create free account', 'मुफ़्त खाता बनाएँ'],
  'home.cta.find': ['Find doctors', 'डॉक्टर खोजें'],
  'home.cta.dashboard': ['Go to dashboard', 'डैशबोर्ड पर जाएँ'],
});
