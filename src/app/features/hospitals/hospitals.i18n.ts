import { registerDict } from '@core/i18n/i18n.service';

registerDict({
  'hosp.title': ['Hospitals & clinics', 'अस्पताल और क्लिनिक'],
  'hosp.desc': [
    'Find hospitals, clinics and diagnostic centres by city or area, see their hours and departments, and get directions.',
    'शहर या इलाक़े से अस्पताल, क्लिनिक और जाँच केंद्र खोजें, उनका समय और विभाग देखें और रास्ता जानें।',
  ],
  'hosp.eyebrow': ['Near you', 'आपके पास'],
  'hosp.sim': ['Fictional hospitals for this demo.', 'इस डेमो के लिए काल्पनिक अस्पताल।'],
  'hosp.emergencyBar': ['Medical emergency? Call 112 (national emergency) or 108 (ambulance).', 'मेडिकल इमरजेंसी? 112 (राष्ट्रीय आपातकालीन नंबर) या 108 (एम्बुलेंस) पर कॉल करें।'],

  // Search & filters
  'hosp.search.label': ['Search hospitals', 'अस्पताल खोजें'],
  'hosp.search.placeholder': ['Search by city, area or name', 'शहर, इलाक़ा या नाम से खोजें'],
  'hosp.filters': ['Filters', 'फ़िल्टर'],
  'hosp.filter.type': ['Type of place', 'जगह का प्रकार'],
  'hosp.filter.all': ['All', 'सभी'],
  'hosp.filter.emergency': ['24×7 emergency', '24×7 इमरजेंसी'],
  'hosp.filter.openNow': ['Open now', 'अभी खुला'],
  'hosp.filter.clear': ['Clear filters', 'फ़िल्टर हटाएँ'],
  'hosp.count': ['{n} places', '{n} जगहें'],
  'hosp.count1': ['1 place', '1 जगह'],
  'hosp.sort.label': ['Sort by', 'क्रम'],
  'hosp.sort.distance': ['Nearest first', 'सबसे पास पहले'],
  'hosp.sort.rating': ['Top rated', 'सबसे अच्छी रेटिंग'],
  'hosp.sort.name': ['Name (A–Z)', 'नाम (A–Z)'],

  // Kinds
  'hosp.kind.multi-specialty': ['Multi-speciality hospital', 'मल्टीस्पेशलिटी अस्पताल'],
  'hosp.kind.clinic': ['Clinic', 'क्लिनिक'],
  'hosp.kind.diagnostic': ['Diagnostic centre', 'जाँच केंद्र'],
  'hosp.kind.maternity': ['Maternity', 'प्रसूति'],
  'hosp.kind.eye-care': ['Eye care', 'नेत्र चिकित्सा'],
  'hosp.kind.dental': ['Dental', 'दंत चिकित्सा'],

  // Location
  'hosp.loc.use': ['Use my location', 'मेरी लोकेशन इस्तेमाल करें'],
  'hosp.loc.locating': ['Finding your location…', 'आपकी लोकेशन ढूँढ रहे हैं…'],
  'hosp.loc.on': ['Showing distance from your location', 'आपकी लोकेशन से दूरी दिखाई जा रही है'],
  'hosp.loc.clear': ['Stop using location', 'लोकेशन बंद करें'],
  'hosp.loc.private': ['Your location is used only on this device to measure distance.', 'आपकी लोकेशन केवल इसी डिवाइस पर दूरी मापने के लिए इस्तेमाल होती है।'],
  'hosp.loc.denied': [
    'Location access was blocked. Allow it in your browser’s site settings, or search by city instead.',
    'लोकेशन की अनुमति नहीं मिली। ब्राउज़र की साइट सेटिंग में अनुमति दें, या शहर से खोजें।',
  ],
  'hosp.loc.timeout': ['We couldn’t get your location in time. Try again, or search by city.', 'समय पर आपकी लोकेशन नहीं मिल सकी। फिर कोशिश करें, या शहर से खोजें।'],
  'hosp.loc.unavailable': ['Your location isn’t available right now. Try again, or search by city.', 'अभी आपकी लोकेशन उपलब्ध नहीं है। फिर कोशिश करें, या शहर से खोजें।'],
  'hosp.loc.unsupported': ['This browser can’t share your location. Search by city instead.', 'यह ब्राउज़र लोकेशन साझा नहीं कर सकता। शहर से खोजें।'],
  'hosp.loc.found': ['Sorted by distance from you', 'आपसे दूरी के हिसाब से क्रम में'],
  'hosp.loc.you': ['You are here', 'आप यहाँ हैं'],

  // View toggle
  'hosp.view.label': ['Show as', 'ऐसे दिखाएँ'],
  'hosp.view.list': ['List', 'सूची'],
  'hosp.view.map': ['Map', 'नक्शा'],

  // Card
  'hosp.emergency': ['Emergency', 'इमरजेंसी'],
  'hosp.open24': ['Open 24×7', '24×7 खुला'],
  'hosp.openNow': ['Open now', 'अभी खुला'],
  'hosp.closedNow': ['Closed now', 'अभी बंद'],
  'hosp.hours': ['Hours', 'समय'],
  'hosp.hours24': ['Open 24 hours · OPD {opd}', '24 घंटे खुला · ओपीडी {opd}'],
  'hosp.distanceKm': ['{km} km away', '{km} किमी दूर'],
  'hosp.distanceM': ['{m} m away', '{m} मीटर दूर'],
  'hosp.departments': ['Departments', 'विभाग'],
  'hosp.more': ['+{n} more', '+{n} और'],
  'hosp.less': ['Show less', 'कम दिखाएँ'],
  'hosp.directions': ['Directions', 'रास्ता'],
  'hosp.directionsAria': ['Directions to {name} (opens OpenStreetMap in a new tab)', '{name} का रास्ता (OpenStreetMap नए टैब में खुलेगा)'],
  'hosp.showOnMap': ['Show on map', 'नक्शे पर दिखाएँ'],
  'hosp.findDoctors': ['Doctors in {city}', '{city} के डॉक्टर'],
  'hosp.doctorsHere': ['{n} doctors on MediEase', 'MediEase पर {n} डॉक्टर'],
  'hosp.beds': ['{n} beds', '{n} बिस्तर'],
  'hosp.since': ['Since {y}', '{y} से'],
  'hosp.phone': ['Phone (demo number)', 'फ़ोन (डेमो नंबर)'],
  'hosp.address': ['Address', 'पता'],

  // Map
  'hosp.map.label': ['Map of the hospitals and clinics in the list', 'सूची के अस्पतालों और क्लिनिकों का नक्शा'],
  'hosp.map.tilesOff': [
    'Map tiles couldn’t load (you may be offline). The pins and the list still work.',
    'नक्शे की टाइलें लोड नहीं हुईं (शायद आप ऑफ़लाइन हैं)। पिन और सूची फिर भी काम करते हैं।',
  ],
  'hosp.map.recenter': ['Fit all results', 'सभी नतीजे दिखाएँ'],
  'hosp.map.pin': ['{n}. {name}', '{n}. {name}'],

  // Empty
  'hosp.empty': ['No places match your search', 'आपकी खोज से कोई जगह नहीं मिली'],
  'hosp.emptyMsg': ['Try another city or area, or clear the filters.', 'कोई दूसरा शहर या इलाक़ा आज़माएँ, या फ़िल्टर हटाएँ।'],

  // Days (for localised hours)
  'hosp.day.Mon': ['Mon', 'सोम'],
  'hosp.day.Tue': ['Tue', 'मंगल'],
  'hosp.day.Wed': ['Wed', 'बुध'],
  'hosp.day.Thu': ['Thu', 'गुरु'],
  'hosp.day.Fri': ['Fri', 'शुक्र'],
  'hosp.day.Sat': ['Sat', 'शनि'],
  'hosp.day.Sun': ['Sun', 'रवि'],
});
