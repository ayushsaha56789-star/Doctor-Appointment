import type { FaqItem, HealthTip, Testimonial } from '@models';
import { POLICIES as P } from '@core/policies';

/** Help-centre FAQs. Answers describe this prototype honestly. */
export const FAQS: FaqItem[] = [
  {
    id: 'faq1', category: 'getting-started',
    q: { en: 'What is MediEase?', hi: 'मेडीईज़ क्या है?' },
    a: {
      en: 'MediEase is a demo app for finding doctors, booking appointments and keeping health records in one place. It runs entirely in your browser with sample data.',
      hi: 'मेडीईज़ डॉक्टर ढूँढने, अपॉइंटमेंट बुक करने और स्वास्थ्य रिकॉर्ड एक जगह रखने का एक डेमो ऐप है। यह पूरी तरह आपके ब्राउज़र में सैंपल डेटा के साथ चलता है।',
    },
    aServer: {
      en: 'MediEase is a demo app for finding doctors, booking appointments and keeping health records in one place. It runs on a demo server with sample data.',
      hi: 'मेडीईज़ डॉक्टर ढूँढने, अपॉइंटमेंट बुक करने और स्वास्थ्य रिकॉर्ड एक जगह रखने का एक डेमो ऐप है। यह सैंपल डेटा वाले एक डेमो सर्वर पर चलता है।',
    },
  },
  {
    id: 'faq2', category: 'getting-started',
    q: { en: 'Can I try it without signing up?', hi: 'क्या मैं बिना साइन अप किए इसे आज़मा सकता/सकती हूँ?' },
    a: {
      en: 'Yes. Use the demo patient, doctor or admin account shown on the login page. You can reset the demo data at any time from Settings.',
      hi: 'हाँ। लॉगिन पेज पर दिए गए डेमो मरीज़, डॉक्टर या एडमिन खाते का इस्तेमाल करें। आप सेटिंग्स से कभी भी डेमो डेटा रीसेट कर सकते हैं।',
    },
    aServer: {
      en: 'Yes. Use the demo patient, doctor or admin account shown on the login page. The demo data is kept on the server; whoever runs it can load the sample data again.',
      hi: 'हाँ। लॉगिन पेज पर दिए गए डेमो मरीज़, डॉक्टर या एडमिन खाते का इस्तेमाल करें। डेमो डेटा सर्वर पर रखा जाता है; जो सर्वर चलाते हैं, वे सैंपल डेटा फिर से लोड कर सकते हैं।',
    },
  },
  {
    id: 'faq3', category: 'booking',
    q: { en: 'How far ahead can I book?', hi: 'मैं कितने दिन पहले तक बुक कर सकता/सकती हूँ?' },
    a: {
      en: `You can book up to ${P.bookingWindowDays} days ahead, in any free slot the doctor has opened.`,
      hi: `आप ${P.bookingWindowDays} दिन आगे तक, डॉक्टर के किसी भी खाली स्लॉट में बुक कर सकते हैं।`,
    },
  },
  {
    id: 'faq4', category: 'booking',
    q: { en: 'Why is my appointment still "pending"?', hi: 'मेरी अपॉइंटमेंट अभी भी "पेंडिंग" क्यों है?' },
    a: {
      en: `Some doctors confirm each request themselves. They are asked to respond within ${P.requestResponseHours} hours, and a declined request is refunded in full.`,
      hi: `कुछ डॉक्टर हर अनुरोध ख़ुद पक्का करते हैं। उनसे ${P.requestResponseHours} घंटे में जवाब देने को कहा जाता है, और अस्वीकार हुए अनुरोध का पूरा पैसा वापस होता है।`,
    },
  },
  {
    id: 'faq5', category: 'booking',
    q: { en: 'Can I reschedule or cancel?', hi: 'क्या मैं समय बदल या रद्द कर सकता/सकती हूँ?' },
    a: {
      en: `You can reschedule up to ${P.maxReschedules} times, until ${P.rescheduleCutoffHours} hours before the visit. Cancel at least ${P.freeCancelHours} hours before for a full refund; later cancellations are not refunded.`,
      hi: `आप विज़िट से ${P.rescheduleCutoffHours} घंटे पहले तक, अधिकतम ${P.maxReschedules} बार समय बदल सकते हैं। पूरा रिफ़ंड पाने के लिए कम से कम ${P.freeCancelHours} घंटे पहले रद्द करें; उसके बाद रद्द करने पर रिफ़ंड नहीं मिलता।`,
    },
  },
  {
    id: 'faq6', category: 'booking',
    q: { en: 'Can I book for a family member?', hi: 'क्या मैं परिवार के किसी सदस्य के लिए बुक कर सकता/सकती हूँ?' },
    a: {
      en: 'Yes. Add them under Family, then choose who the visit is for while booking.',
      hi: 'हाँ। उन्हें "परिवार" में जोड़ें, फिर बुकिंग के समय चुनें कि विज़िट किसके लिए है।',
    },
    roles: ['patient'],
  },
  {
    id: 'faq7', category: 'payments',
    q: { en: 'Is any real money charged?', hi: 'क्या कोई असली पैसा लिया जाता है?' },
    a: {
      en: `No. All payments and refunds are simulated and no payment gateway is contacted. The fee shown includes a ₹${P.platformFee} platform fee for illustration.`,
      hi: `नहीं। सभी भुगतान और रिफ़ंड सिम्युलेटेड हैं और किसी पेमेंट गेटवे से संपर्क नहीं होता। दिखाई गई फ़ीस में उदाहरण के लिए ₹${P.platformFee} प्लेटफ़ॉर्म फ़ीस शामिल है।`,
    },
  },
  {
    id: 'faq8', category: 'payments',
    q: { en: 'What does "Pay at clinic" mean?', hi: '"क्लिनिक पर भुगतान" का क्या मतलब है?' },
    a: {
      en: 'The booking is held without an online payment, and you would pay at the visit. In this demo nothing is collected either way.',
      hi: 'बुकिंग बिना ऑनलाइन भुगतान के रखी जाती है, और आप विज़िट के समय भुगतान करते। इस डेमो में किसी भी तरह कोई पैसा नहीं लिया जाता।',
    },
  },
  {
    id: 'faq9', category: 'consultation',
    q: { en: 'How do video consultations work?', hi: 'वीडियो परामर्श कैसे काम करता है?' },
    a: {
      en: `Open the appointment and press Join up to ${P.videoJoinEarlyMinutes} minutes before the start time. The video room in this demo is a simulation.`,
      hi: `अपॉइंटमेंट खोलें और शुरू होने से ${P.videoJoinEarlyMinutes} मिनट पहले तक "जुड़ें" दबाएँ। इस डेमो में वीडियो रूम एक सिमुलेशन है।`,
    },
    aServer: {
      en: `Open the appointment and press Join up to ${P.videoJoinEarlyMinutes} minutes before the start time. The call goes straight between you and the doctor and isn’t recorded.`,
      hi: `अपॉइंटमेंट खोलें और शुरू होने से ${P.videoJoinEarlyMinutes} मिनट पहले तक "जुड़ें" दबाएँ। कॉल सीधे आपके और डॉक्टर के बीच होती है और रिकॉर्ड नहीं की जाती।`,
    },
    aRelay: {
      en: `Open the appointment and press Join up to ${P.videoJoinEarlyMinutes} minutes before the start time. The call goes between you and the doctor, or through a relay server on networks where you can’t connect directly. The relay passes it on encrypted, and the call isn’t recorded.`,
      hi: `अपॉइंटमेंट खोलें और शुरू होने से ${P.videoJoinEarlyMinutes} मिनट पहले तक "जुड़ें" दबाएँ। कॉल आपके और डॉक्टर के बीच होती है, या जिन नेटवर्क पर आप सीधे नहीं जुड़ पाते, वहाँ एक रिले सर्वर से होकर। रिले उसे एन्क्रिप्टेड रूप में ही आगे भेजता है, और कॉल रिकॉर्ड नहीं की जाती।`,
    },
  },
  {
    id: 'faq10', category: 'consultation',
    q: { en: 'Will I get SMS or email reminders?', hi: 'क्या मुझे एसएमएस या ईमेल रिमाइंडर मिलेंगे?' },
    a: {
      en: 'No. Reminders and notifications appear inside the app only; nothing is ever sent by SMS, email or WhatsApp.',
      hi: 'नहीं। रिमाइंडर और सूचनाएँ सिर्फ़ ऐप के अंदर दिखती हैं; एसएमएस, ईमेल या व्हाट्सऐप से कुछ भी नहीं भेजा जाता।',
    },
  },
  {
    id: 'faq11', category: 'records',
    q: { en: 'Where are my records stored?', hi: 'मेरे रिकॉर्ड कहाँ सेव होते हैं?' },
    a: {
      en: "Everything is saved in your browser's local storage on this device. It is not encrypted or backed up, so please don't upload real medical documents.",
      hi: 'सब कुछ इसी डिवाइस पर आपके ब्राउज़र की लोकल स्टोरेज में सेव होता है। यह एन्क्रिप्टेड नहीं है और इसका बैकअप नहीं होता, इसलिए कृपया असली मेडिकल दस्तावेज़ अपलोड न करें।',
    },
    aServer: {
      en: "On the MediEase demo server, with your account. It is a demo, not a secure medical records system, so please don't upload real medical documents.",
      hi: 'MediEase के डेमो सर्वर पर, आपके खाते के साथ। यह एक डेमो है, सुरक्षित मेडिकल रिकॉर्ड सिस्टम नहीं, इसलिए कृपया असली मेडिकल दस्तावेज़ अपलोड न करें।',
    },
  },
  {
    id: 'faq12', category: 'records',
    q: { en: 'Can I share a report with my doctor?', hi: 'क्या मैं अपनी रिपोर्ट डॉक्टर के साथ साझा कर सकता/सकती हूँ?' },
    a: {
      en: 'Yes. Attach records while booking, or share them from the record page. Only the doctors you choose can see them.',
      hi: 'हाँ। बुकिंग के समय रिकॉर्ड जोड़ें या रिकॉर्ड पेज से साझा करें। सिर्फ़ आपके चुने हुए डॉक्टर ही उन्हें देख सकते हैं।',
    },
    roles: ['patient'],
  },
  {
    id: 'faq13', category: 'privacy',
    q: { en: 'Is my data safe?', hi: 'क्या मेरा डेटा सुरक्षित है?' },
    a: {
      en: "This is a prototype: data, including passwords, sits unencrypted in your browser's local storage. Anyone using this browser could read it, so use only the sample data.",
      hi: 'यह एक प्रोटोटाइप है: पासवर्ड समेत सारा डेटा आपके ब्राउज़र की लोकल स्टोरेज में बिना एन्क्रिप्शन के रहता है। इस ब्राउज़र का कोई भी उपयोगकर्ता इसे पढ़ सकता है, इसलिए सिर्फ़ सैंपल डेटा इस्तेमाल करें।',
    },
    aServer: {
      en: "This is a prototype on a demo server. Passwords are stored hashed, but the data isn't protected the way real health records must be, so use only the sample data.",
      hi: 'यह एक डेमो सर्वर पर चलने वाला प्रोटोटाइप है। पासवर्ड हैश करके रखे जाते हैं, लेकिन डेटा उस तरह सुरक्षित नहीं है जैसे असली स्वास्थ्य रिकॉर्ड होने चाहिए, इसलिए सिर्फ़ सैंपल डेटा इस्तेमाल करें।',
    },
  },
  {
    id: 'faq14', category: 'privacy',
    q: { en: 'Is MediAssist a doctor?', hi: 'क्या मेडीअसिस्ट एक डॉक्टर है?' },
    a: {
      en: "No. MediAssist is a rule-based helper that explains how the app works and suggests which kind of specialist to see. It can't diagnose, prescribe or handle emergencies — call 112 in an emergency.",
      hi: 'नहीं। मेडीअसिस्ट नियमों पर चलने वाला सहायक है, जो ऐप के बारे में बताता है और सुझाता है कि किस तरह के विशेषज्ञ को दिखाएँ। यह बीमारी की पहचान, दवा या आपातकाल नहीं संभाल सकता — आपातकाल में 112 पर कॉल करें।',
    },
  },
  {
    id: 'faq15', category: 'doctors',
    q: { en: 'Are these real doctors?', hi: 'क्या ये असली डॉक्टर हैं?' },
    a: {
      en: 'No. All doctors, hospitals, registration numbers and reviews are fictional sample data.',
      hi: 'नहीं। सभी डॉक्टर, अस्पताल, पंजीकरण नंबर और समीक्षाएँ काल्पनिक सैंपल डेटा हैं।',
    },
  },
  {
    id: 'faq16', category: 'doctors',
    q: { en: 'How do I set my availability?', hi: 'मैं अपनी उपलब्धता कैसे सेट करूँ?' },
    a: {
      en: 'Go to Availability to set weekly hours, slot length and leave days. Patients only see the slots you open.',
      hi: 'साप्ताहिक समय, स्लॉट की अवधि और छुट्टी के दिन सेट करने के लिए "उपलब्धता" में जाएँ। मरीज़ों को सिर्फ़ वही स्लॉट दिखते हैं जो आप खोलते हैं।',
    },
    roles: ['doctor'],
  },
  {
    id: 'faq17', category: 'account',
    q: { en: 'How do reviews work?', hi: 'समीक्षाएँ कैसे काम करती हैं?' },
    a: {
      en: `After a completed visit you can rate the doctor within ${P.reviewWindowDays} days. Reviews linked to a visit are marked as verified, and admins moderate reported reviews.`,
      hi: `पूरी हुई विज़िट के बाद आप ${P.reviewWindowDays} दिनों के भीतर डॉक्टर को रेटिंग दे सकते हैं। विज़िट से जुड़ी समीक्षाएँ "सत्यापित" दिखती हैं, और रिपोर्ट की गई समीक्षाओं की जाँच एडमिन करते हैं।`,
    },
  },
];

export const HEALTH_TIPS: HealthTip[] = [
  {
    id: 'tip1', icon: 'droplet', tone: 'blue',
    title: { en: 'Stay hydrated', hi: 'पानी भरपूर पिएँ' },
    body: { en: 'Aim for 8 glasses of water a day, and more in hot weather or after exercise.', hi: 'दिन में लगभग 8 गिलास पानी पिएँ, गर्मी में या व्यायाम के बाद और ज़्यादा।' },
  },
  {
    id: 'tip2', icon: 'moon', tone: 'purple', specializationId: 'psychiatry',
    title: { en: 'Protect your sleep', hi: 'अपनी नींद का ध्यान रखें' },
    body: { en: 'Keep regular sleep times and put screens away an hour before bed.', hi: 'सोने-जागने का समय तय रखें और सोने से एक घंटा पहले स्क्रीन दूर रख दें।' },
  },
  {
    id: 'tip3', icon: 'footprints', tone: 'green', specializationId: 'cardiology',
    title: { en: 'Walk every day', hi: 'रोज़ टहलें' },
    body: { en: 'A brisk 30-minute walk most days is good for your heart and mood.', hi: 'ज़्यादातर दिनों में 30 मिनट तेज़ चलना दिल और मन दोनों के लिए अच्छा है।' },
  },
  {
    id: 'tip4', icon: 'apple', tone: 'red', specializationId: 'gastroenterology',
    title: { en: 'Fill half your plate with vegetables', hi: 'आधी थाली सब्ज़ियों से भरें' },
    body: { en: 'Fibre from vegetables, fruit and whole grains keeps digestion regular.', hi: 'सब्ज़ियों, फलों और साबुत अनाज का फ़ाइबर पाचन को ठीक रखता है।' },
  },
  {
    id: 'tip5', icon: 'sun', tone: 'amber', specializationId: 'dermatology',
    title: { en: 'Use sunscreen', hi: 'सनस्क्रीन लगाएँ' },
    body: { en: 'Apply SPF 30 or higher when outdoors, even on cloudy days.', hi: 'बाहर जाते समय SPF 30 या उससे ज़्यादा वाली सनस्क्रीन लगाएँ, बादल वाले दिन भी।' },
  },
  {
    id: 'tip6', icon: 'brain', tone: 'teal', specializationId: 'neurology',
    title: { en: 'Take screen breaks', hi: 'स्क्रीन से ब्रेक लें' },
    body: { en: 'Every 20 minutes, look at something 20 feet away for 20 seconds.', hi: 'हर 20 मिनट में, 20 फ़ुट दूर किसी चीज़ को 20 सेकंड तक देखें।' },
  },
];

export const TESTIMONIALS: Testimonial[] = [
  {
    id: 'tm1', name: 'Aditi S.', city: 'Bengaluru', role: 'patient', rating: 5,
    text: { en: 'Booked a pediatrician for my son in two minutes, and the reminder made sure we didn’t miss his vaccine.', hi: 'बेटे के लिए दो मिनट में बाल रोग विशेषज्ञ बुक हो गया, और रिमाइंडर की वजह से उसका टीका नहीं छूटा।' },
  },
  {
    id: 'tm2', name: 'Farooq A.', city: 'Hyderabad', role: 'patient', rating: 5,
    text: { en: 'The video consult saved me a long trip across the city. All my reports were in one place.', hi: 'वीडियो परामर्श से शहर के उस पार जाने की लंबी यात्रा बच गई। मेरी सारी रिपोर्ट एक ही जगह थीं।' },
  },
  {
    id: 'tm3', name: 'Dr. Meghna P.', city: 'Pune', role: 'doctor', rating: 5,
    text: { en: 'Managing requests and follow-ups from one dashboard keeps my clinic days calm.', hi: 'एक ही डैशबोर्ड से अनुरोध और फ़ॉलो-अप संभालने से क्लिनिक के दिन आराम से निकलते हैं।' },
  },
  {
    id: 'tm4', name: 'Ramesh K.', city: 'Chennai', role: 'patient', rating: 4,
    text: { en: 'Simple enough for my parents to use. The Hindi option is a big help.', hi: 'मेरे माता-पिता भी आसानी से चला लेते हैं। हिंदी का विकल्प बहुत काम आता है।' },
  },
  {
    id: 'tm5', name: 'Shreya M.', city: 'Mumbai', role: 'patient', rating: 5,
    text: { en: 'I could compare fees, timings and reviews before choosing a dermatologist.', hi: 'त्वचा विशेषज्ञ चुनने से पहले मैं फ़ीस, समय और समीक्षाओं की तुलना कर पाई।' },
  },
  {
    id: 'tm6', name: 'Dr. Arun V.', city: 'New Delhi', role: 'doctor', rating: 4,
    text: { en: 'Writing prescriptions and notes right after the consult saves me time every evening.', hi: 'परामर्श के तुरंत बाद पर्चा और नोट्स लिखने से हर शाम मेरा समय बचता है।' },
  },
];
