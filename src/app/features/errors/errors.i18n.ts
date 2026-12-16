import { registerDict } from '@core/i18n/i18n.service';

registerDict({
  // Shared actions
  'err.home': ['Go to home', 'होम पर जाएँ'],
  'err.dashboard': ['Go to my dashboard', 'मेरे डैशबोर्ड पर जाएँ'],
  'err.back': ['Go back', 'वापस जाएँ'],
  'err.helpful': ['Helpful links', 'उपयोगी लिंक'],

  // Quick links
  'err.link.doctors': ['Find a doctor', 'डॉक्टर खोजें'],
  'err.link.doctorsHint': ['Search by name, speciality or city', 'नाम, विशेषज्ञता या शहर से खोजें'],
  'err.link.specializations': ['Browse specializations', 'विशेषज्ञताएँ देखें'],
  'err.link.specializationsHint': ['Find the right kind of care', 'सही इलाज का प्रकार चुनें'],
  'err.link.help': ['Help & support', 'सहायता और सपोर्ट'],
  'err.link.helpHint': ['Answers to common questions', 'आम सवालों के जवाब'],
  'err.link.appointments': ['My appointments', 'मेरे अपॉइंटमेंट'],
  'err.link.appointmentsHint': ['Today and upcoming visits', 'आज और आने वाली विज़िट'],
  'err.link.patients': ['My patients', 'मेरे मरीज़'],
  'err.link.patientsHint': ['History, notes and records', 'इतिहास, नोट्स और रिकॉर्ड'],
  'err.link.manageDoctors': ['Manage doctors', 'डॉक्टर प्रबंधित करें'],
  'err.link.manageDoctorsHint': ['Approve and edit profiles', 'प्रोफ़ाइल स्वीकृत और संपादित करें'],
  'err.link.reports': ['Reports', 'रिपोर्ट'],
  'err.link.reportsHint': ['Bookings, revenue and trends', 'बुकिंग, आय और रुझान'],

  // 404
  'err.nf.eyebrow': ['Error 404', 'त्रुटि 404'],
  'err.nf.title': ['We couldn’t find that page', 'यह पेज नहीं मिला'],
  'err.nf.body': [
    'The link may be old, or the page may have moved. Let’s get you back on track.',
    'हो सकता है लिंक पुराना हो या पेज कहीं और चला गया हो। चलिए, आपको सही जगह पहुँचाते हैं।',
  ],
  'err.nf.path': ['You asked for', 'आपने यह पता खोला'],
  'err.nf.art': ['Illustration: a heart with a heartbeat line between two fours', 'चित्र: दो चार के बीच धड़कन वाली रेखा के साथ एक दिल'],

  // Access denied
  'err.ad.eyebrow': ['Access denied', 'पहुँच नहीं है'],
  'err.ad.title': ['This page isn’t open to your account', 'यह पेज आपके खाते के लिए नहीं है'],
  'err.ad.titleGuest': ['Please sign in to continue', 'आगे बढ़ने के लिए साइन इन करें'],
  'err.ad.body': [
    'Each area of MediEase is for one kind of account. Switch accounts or head back to your own dashboard.',
    'MediEase का हर हिस्सा एक तरह के खाते के लिए है। खाता बदलें या अपने डैशबोर्ड पर लौटें।',
  ],
  'err.ad.bodyGuest': [
    'This page needs you to be signed in. Log in and we’ll take you straight there.',
    'इस पेज के लिए साइन इन ज़रूरी है। लॉग इन करें, हम आपको सीधे वहीं ले जाएँगे।',
  ],
  'err.ad.from': ['Page you tried', 'आपने यह पेज खोलना चाहा'],
  'err.ad.for': ['Meant for', 'किसके लिए'],
  'err.ad.forValue': ['{area} accounts', '{area} खाते'],
  'err.ad.signedIn': ['Signed in as', 'साइन इन'],
  'err.ad.signedInValue': ['{name} ({role})', '{name} ({role})'],
  'err.ad.switch': ['Sign in with another account', 'दूसरे खाते से साइन इन करें'],
  'err.ad.login': ['Log in', 'लॉग इन करें'],
  'err.ad.signedOut': ['You’ve been signed out', 'आप साइन आउट हो गए हैं'],
  'err.ad.signedOutHint': ['Sign in with the account you need.', 'जिस खाते की ज़रूरत है, उससे साइन इन करें।'],
  'err.ad.demoTip': [
    'Demo tip: on the login page, pick the {area} demo card to open this area.',
    'डेमो टिप: यह हिस्सा खोलने के लिए लॉग इन पेज पर {area} डेमो कार्ड चुनें।',
  ],
  'err.ad.art': ['Illustration: a locked shield', 'चित्र: ताले वाली ढाल'],
});
