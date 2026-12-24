import { registerDict } from '@core/i18n/i18n.service';

/** MediAssist chat UI text. Replies come from the engine, already localized. */
registerDict({
  'assistant.name': ['MediAssist', 'MediAssist'],
  'assistant.tagline': ['Informational helper, not a doctor', 'जानकारी देने वाला सहायक, डॉक्टर नहीं'],
  'assistant.open': ['Open MediAssist chat', 'MediAssist चैट खोलें'],
  'assistant.closeChat': ['Close MediAssist chat', 'MediAssist चैट बंद करें'],
  'assistant.ask': ['Ask MediAssist', 'MediAssist से पूछें'],
  'assistant.nudge.title': ["Hi, I'm MediAssist", 'नमस्ते, मैं MediAssist हूं'],
  'assistant.nudge.body': [
    'Need help finding a doctor or booking a visit? Ask me.',
    'डॉक्टर ढूंढने या अपॉइंटमेंट बुक करने में मदद चाहिए? मुझसे पूछें।',
  ],
  'assistant.nudge.dismiss': ['Dismiss', 'हटाएं'],
  'assistant.clear': ['Clear chat', 'चैट साफ़ करें'],
  'assistant.clear.title': ['Clear this chat?', 'यह चैट साफ़ करें?'],
  'assistant.clear.message': [
    "The conversation will be removed from this device. This can't be undone.",
    'यह बातचीत इस डिवाइस से हट जाएगी। इसे वापस नहीं लाया जा सकता।',
  ],
  'assistant.cleared': ['Chat cleared', 'चैट साफ़ हो गई'],
  'assistant.intro.title': ['What I can help with', 'मैं किसमें मदद कर सकता हूं'],
  'assistant.intro.body': [
    "I answer questions about using MediEase and share general health information. I can't diagnose conditions or prescribe medicines.",
    'मैं MediEase इस्तेमाल करने से जुड़े सवालों के जवाब देता हूं और सेहत की सामान्य जानकारी देता हूं। मैं बीमारी की पहचान नहीं कर सकता और न ही दवा लिख सकता हूं।',
  ],
  'assistant.intro.emergency': [
    'In an emergency, call 112, or 108 for an ambulance.',
    'आपातकाल में 112 पर कॉल करें, या एम्बुलेंस के लिए 108 पर।',
  ],
  'assistant.disclaimer': [
    'General information only, not a diagnosis. Please consult a qualified doctor.',
    'यह सिर्फ़ सामान्य जानकारी है, निदान नहीं। कृपया किसी योग्य डॉक्टर से सलाह लें।',
  ],
  'assistant.input.label': ['Message MediAssist', 'MediAssist को संदेश लिखें'],
  'assistant.input.placeholder': ['Ask about doctors or symptoms…', 'डॉक्टर या लक्षणों के बारे में पूछें…'],
  'assistant.hint': ['Enter to send · Shift + Enter for a new line', 'भेजने के लिए Enter · नई लाइन के लिए Shift + Enter'],
  'assistant.typing': ['MediAssist is typing…', 'MediAssist लिख रहा है…'],
  'assistant.you': ['You', 'आप'],
  'assistant.quick': ['Quick actions', 'झटपट विकल्प'],
  'assistant.suggestions': ['Suggested questions', 'सुझाए गए सवाल'],
  'assistant.latest': ['Jump to the latest message', 'नए संदेश पर जाएं'],
  'assistant.local': ['Chat history stays on this device.', 'चैट हिस्ट्री सिर्फ़ इसी डिवाइस पर रहती है।'],
  'assistant.server': [
    'Answers come from the MediEase server, which doesn’t keep your messages. Chat history stays on this device.',
    'जवाब MediEase सर्वर से आते हैं, जो आपके संदेश सहेजकर नहीं रखता। चैट हिस्ट्री सिर्फ़ इसी डिवाइस पर रहती है।',
  ],
  'assistant.error': [
    'Sorry, something went wrong on my side. Please try again.',
    'माफ़ करें, मेरी तरफ़ से कुछ गड़बड़ हो गई। कृपया दोबारा कोशिश करें।',
  ],
  'assistant.severity.emergency': ['Emergency', 'आपातकाल'],
  'assistant.severity.caution': ['Please take care', 'कृपया ध्यान दें'],
  'assistant.chars': ['{count} of {max} characters', '{max} में से {count} अक्षर'],
  'assistant.log': ['Conversation with MediAssist', 'MediAssist के साथ बातचीत'],
});
