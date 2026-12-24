import { registerDict } from '@core/i18n/i18n.service';
import './admin.i18n';

registerDict({
  'adm.activity.title': ['Activity log', 'गतिविधि लॉग'],
  'adm.activity.desc': [
    'Every booking, approval, sign-in and admin change on the platform, newest first.',
    'प्लेटफ़ॉर्म पर हर बुकिंग, मंज़ूरी, साइन-इन और एडमिन बदलाव, नए से पुराने क्रम में।',
  ],
  'adm.activity.searchLabel': ['Search the activity log', 'गतिविधि लॉग खोजें'],
  'adm.activity.searchPh': ['Action, person or details', 'कार्रवाई, व्यक्ति या विवरण'],
  'adm.activity.allActors': ['Everyone', 'सभी'],
  'adm.activity.day': ['Day', 'दिन'],
  'adm.activity.clearDay': ['Clear the day filter', 'दिन का फ़िल्टर हटाएँ'],
  'adm.activity.all': ['All entries', 'सभी प्रविष्टियाँ'],
  'adm.activity.levels': ['Filter by level', 'स्तर से फ़िल्टर करें'],
  'adm.activity.clear': ['Clear log', 'लॉग साफ़ करें'],
  'adm.activity.confirmTitle': ['Clear the whole activity log?', 'पूरा गतिविधि लॉग साफ़ करें?'],
  'adm.activity.confirmMsg': [
    'All {n} entries are deleted from this demo and can’t be brought back. One “log cleared” entry is kept as a record.',
    'इस डेमो से सभी {n} प्रविष्टियाँ हट जाएँगी और वापस नहीं आएँगी। रिकॉर्ड के लिए एक “लॉग साफ़ किया गया” प्रविष्टि रहेगी।',
  ],
  'adm.activity.cleared': ['Activity log cleared', 'गतिविधि लॉग साफ़ किया गया'],
  'adm.activity.clearedMsg': ['{n} entries removed.', '{n} प्रविष्टियाँ हटाई गईं।'],
  'adm.activity.empty': ['No activity yet', 'अभी कोई गतिविधि नहीं'],
  'adm.activity.emptyMsg': [
    'Bookings, approvals, sign-ins and admin changes show up here as they happen.',
    'बुकिंग, मंज़ूरी, साइन-इन और एडमिन बदलाव होते ही यहाँ दिखते हैं।',
  ],
  'adm.activity.entries': ['{n} entries', '{n} प्रविष्टियाँ'],
  'adm.activity.storage': [
    'Demo prototype: the log is kept in this browser’s storage, not secure storage.',
    'डेमो प्रोटोटाइप: लॉग इसी ब्राउज़र के स्टोरेज में रहता है, सुरक्षित स्टोरेज में नहीं।',
  ],
  'adm.activity.storageServer': [
    'The log is kept on the server and can only be added to: no entry can be changed or deleted.',
    'लॉग सर्वर पर रहता है और उसमें सिर्फ़ जोड़ा जा सकता है: कोई प्रविष्टि बदली या हटाई नहीं जा सकती।',
  ],
  'adm.activity.csvName': ['activity log', 'गतिविधि लॉग'],
  'adm.activity.details': ['Details', 'विवरण'],
});
