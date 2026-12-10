import React, { createContext, useContext, useEffect, useState } from 'react';

export type SupportedLang = 'en' | 'hi' | 'mr' | 'kn' | 'ta' | 'bn' | 'te' | 'ml';

export interface LanguageMeta {
  code: SupportedLang;
  nativeLabel: string;
  englishName: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: 'en', nativeLabel: 'English', englishName: 'English' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishName: 'Hindi' },
  { code: 'mr', nativeLabel: 'मराठी', englishName: 'Marathi' },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ', englishName: 'Kannada' },
  { code: 'ta', nativeLabel: 'தமிழ்', englishName: 'Tamil' },
  { code: 'bn', nativeLabel: 'বাংলা', englishName: 'Bengali' },
  { code: 'te', nativeLabel: 'తెలుగు', englishName: 'Telugu' },
  { code: 'ml', nativeLabel: 'മലയാളം', englishName: 'Malayalam' },
];

type TranslationKey =
  | 'navPlanner'
  | 'navMap'
  | 'navSystems'
  | 'navCities'
  | 'navInsights'
  | 'searchAtlas'
  | 'heroHeadline'
  | 'bookOfficialTicket'
  | 'tripHotelPlanner'
  | 'openStreetMapAtlas'
  | 'locateMe'
  | 'liveHelperTitle'
  | 'timeToReach'
  | 'timeToLeaveNow'
  | 'upcomingCountdown'
  | 'bookTicket'
  | 'doorToDoorRouter'
  | 'carbonSavingsTitle';

const TRANSLATIONS: Record<SupportedLang, Record<TranslationKey, string>> = {
  en: {
    navPlanner: 'Trip Planner',
    navMap: 'Live Map',
    navSystems: 'Systems',
    navCities: 'Cities',
    navInsights: 'Insights',
    searchAtlas: 'Search Atlas',
    heroHeadline: 'Plan, Track & Book India’s Metro, Rail & Bus Networks',
    bookOfficialTicket: 'Book Official Ticket',
    tripHotelPlanner: 'Trip & Hotel Planner',
    openStreetMapAtlas: 'OpenStreetMap Atlas',
    locateMe: 'Locate Me',
    liveHelperTitle: 'Station Access Time & Live Leave Alert',
    timeToReach: 'Time to Reach Station',
    timeToLeaveNow: 'Time to leave now',
    upcomingCountdown: 'Upcoming departure countdown',
    bookTicket: 'Book Ticket',
    doorToDoorRouter: 'Multi-Modal Door-to-Door Route',
    carbonSavingsTitle: 'Sustainability & Commute Cost Impact',
  },
  hi: {
    navPlanner: 'यात्रा योजना',
    navMap: 'लाइव मैप',
    navSystems: 'नेटवर्क',
    navCities: 'शहर',
    navInsights: 'आँकड़े',
    searchAtlas: 'खोजें',
    heroHeadline: 'भारत के मेट्रो, रेल और बस नेटवर्क की योजना, ट्रैकिंग और टिकट बुकिंग',
    bookOfficialTicket: 'आधिकारिक टिकट बुक करें',
    tripHotelPlanner: 'यात्रा और होटल प्लानर',
    openStreetMapAtlas: 'ओपनस्ट्रीटमैप एटलस',
    locateMe: 'मेरी लोकेशन',
    liveHelperTitle: 'स्टेशन पहुँचने का समय और प्रस्थान अलर्ट',
    timeToReach: 'स्टेशन पहुँचने का समय',
    timeToLeaveNow: 'अभी निकलने का समय है',
    upcomingCountdown: 'अगली ट्रेन का काउंटडाउन',
    bookTicket: 'टिकट बुक करें',
    doorToDoorRouter: 'मल्टी-मॉडल डोर-टू-डोर रूट',
    carbonSavingsTitle: 'पर्यावरण और यात्रा बचत प्रभाव',
  },
  mr: {
    navPlanner: 'प्रवास नियोजक',
    navMap: 'लाईव्ह नकाशा',
    navSystems: 'प्रणाली',
    navCities: 'शहरे',
    navInsights: 'आकडेवारी',
    searchAtlas: 'शोधा',
    heroHeadline: 'भारतातील मेट्रो, रेल्वे आणि बस नेटवर्कचे नियोजन व तिकीट बुकिंग',
    bookOfficialTicket: 'अधिकृत तिकीट बुक करा',
    tripHotelPlanner: 'प्रवास व हॉटेल नियोजक',
    openStreetMapAtlas: 'ओपनस्ट्रीटमॅप ॲटलस',
    locateMe: 'माझे स्थान',
    liveHelperTitle: 'स्थानकावर पोहोचण्याचा वेळ आणि निघण्याचा अलर्ट',
    timeToReach: 'स्थानकापर्यंत वेळ',
    timeToLeaveNow: 'आता निघण्याची वेळ झाली',
    upcomingCountdown: 'पुढील सेवेचा काउंटडाऊन',
    bookTicket: 'तिकीट बुक करा',
    doorToDoorRouter: 'मल्टी-मॉडल मार्ग नियोजन',
    carbonSavingsTitle: 'कार्बन आणि खर्चातील बचत',
  },
  kn: {
    navPlanner: 'ಪ್ರಯಾಣ ಯೋಜಕ',
    navMap: 'ಲೈವ್ ನಕ್ಷೆ',
    navSystems: 'ವ್ಯವಸ್ಥೆಗಳು',
    navCities: 'ನಗರಗಳು',
    navInsights: 'ಅಂಕಿಅಂಶ',
    searchAtlas: 'ಹುಡುಕಿ',
    heroHeadline: 'ಭಾರತದ ಮೆಟ್ರೋ, ರೈಲು ಮತ್ತು ಬಸ್ ಸೇವೆಗಳ ಯೋಜನೆ ಮತ್ತು ಟಿಕೆಟ್ ಬುಕಿಂಗ್',
    bookOfficialTicket: 'ಅಧಿಕೃತ ಟಿಕೆಟ್ ಬುಕ್ ಮಾಡಿ',
    tripHotelPlanner: 'ಪ್ರವಾಸ ಮತ್ತು ಹೋಟೆಲ್ ಯೋಜಕ',
    openStreetMapAtlas: 'ಓಪನ್‌ಸ್ಟ್ರೀಟ್‌ಮ್ಯಾಪ್ ನಕ್ಷೆ',
    locateMe: 'ನನ್ನ ಸ್ಥಳ',
    liveHelperTitle: 'ನಿಲ್ದಾಣ ತಲುಪುವ ಸಮಯ ಮತ್ತು ಹೊರಡುವ ಎಚ್ಚರಿಕೆ',
    timeToReach: 'ನಿಲ್ದಾಣಕ್ಕೆ ತಲುಪುವ ಸಮಯ',
    timeToLeaveNow: 'ಈಗ ಹೊರಡುವ ಸಮಯ',
    upcomingCountdown: 'ಮುಂದಿನ ರೈಲು ಕೌಂಟ್‌ಡೌನ್',
    bookTicket: 'ಟಿಕೆಟ್ ಬುಕ್ ಮಾಡಿ',
    doorToDoorRouter: 'ಬಹು-ವಿಧಾನ ಮಾರ್ಗ ಯೋಜನೆ',
    carbonSavingsTitle: 'ಪರಿಸರ ಮತ್ತು ವೆಚ್ಚದ ಉಳಿತಾಯ',
  },
  ta: {
    navPlanner: 'பயண திட்டம்',
    navMap: 'நேரடி வரைபடம்',
    navSystems: 'அமைப்புகள்',
    navCities: 'நகரங்கள்',
    navInsights: 'புள்ளிவிவரம்',
    searchAtlas: 'தேடு',
    heroHeadline: 'இந்திய மெட்ரோ, ரயில் மற்றும் பேருந்து பயண திட்டமிடல் & டிக்கெட்',
    bookOfficialTicket: 'அதிகாரப்பூர்வ டிக்கெட்',
    tripHotelPlanner: 'பயணம் & ஹோட்டல் திட்டம்',
    openStreetMapAtlas: 'ஓபன்ஸ்ட்ரீட்மேப் வரைபடம்',
    locateMe: 'என் இடம்',
    liveHelperTitle: 'நிலையம் செல்லும் நேரம் & புறப்படும் எச்சரிக்கை',
    timeToReach: 'நிலையம் அடையும் நேரம்',
    timeToLeaveNow: 'இப்போது புறப்பட வேண்டிய நேரம்',
    upcomingCountdown: 'அடுத்த சேவை கவுண்டவுன்',
    bookTicket: 'டிக்கெட் பதிவு',
    doorToDoorRouter: 'பல-முறை பயண வழி',
    carbonSavingsTitle: 'சுற்றுச்சூழல் & செலவு சேமிப்பு',
  },
  bn: {
    navPlanner: 'ভ্রমণ পরিকল্পনা',
    navMap: 'লাইভ ম্যাপ',
    navSystems: 'নেটওয়ার্ক',
    navCities: 'শহরসমূহ',
    navInsights: 'পরিসংখ্যান',
    searchAtlas: 'অনুসন্ধান',
    heroHeadline: 'ভারতের মেট্রো, রেল ও বাস নেটওয়ার্ক পরিকল্পনা ও টিকিট বুকিং',
    bookOfficialTicket: 'অফিশিয়াল টিকিট বুক করুন',
    tripHotelPlanner: 'ভ্রমণ ও হোটেল প্ল্যানার',
    openStreetMapAtlas: 'ওপেনস্ট্রিটম্যাপ অ্যাটলাস',
    locateMe: 'আমার অবস্থান',
    liveHelperTitle: 'স্টেশনে পৌঁছানোর সময় ও যাত্রার সতর্কতা',
    timeToReach: 'স্টেশনে পৌঁছানোর সময়',
    timeToLeaveNow: 'এখনই বেরোনোর সময়',
    upcomingCountdown: 'পরবর্তী ট্রেনের কাউন্টডাউন',
    bookTicket: 'টিকিট বুক করুন',
    doorToDoorRouter: 'মাল্টি-মোডাল রুট প্ল্যানার',
    carbonSavingsTitle: 'কার্বন ও খরচ সাশ্রয়',
  },
  te: {
    navPlanner: 'ప్రయాణ ప్లానర్',
    navMap: 'లైవ్ మ్యాప్',
    navSystems: 'నెట్‌వర్క్‌లు',
    navCities: 'నగరాలు',
    navInsights: 'గణాంకాలు',
    searchAtlas: 'శోధించండి',
    heroHeadline: 'భారత మెట్రో, రైలు & బస్సు ప్రయాణ ప్రణాళిక మరియు టికెట్ బుకింగ్',
    bookOfficialTicket: 'అధికారిక టికెట్ బుక్ చేయండి',
    tripHotelPlanner: 'ట్రిప్ & హోటల్ ప్లానర్',
    openStreetMapAtlas: 'ఓపెన్‌స్ట్రీట్‌మ్యాప్ అట్లాస్',
    locateMe: 'నా స్థానం',
    liveHelperTitle: 'స్టేషన్ చేరే సమయం & బయలుదేరే అలర్ట్',
    timeToReach: 'స్టేషన్ చేరే సమయం',
    timeToLeaveNow: 'ఇప్పుడు బయలుదేరే సమయం',
    upcomingCountdown: 'తదుపరి సర్వీస్ కౌంట్‌డౌన్',
    bookTicket: 'టికెట్ బుక్ చేయండి',
    doorToDoorRouter: 'మల్టీ-మోడల్ రూట్ ప్లానర్',
    carbonSavingsTitle: 'కార్బన్ & ఖర్చు ఆదా',
  },
  ml: {
    navPlanner: 'യാത്രാ പ്ലാനർ',
    navMap: 'ലൈവ് മാപ്പ്',
    navSystems: 'ശൃംഖലകൾ',
    navCities: 'നഗരങ്ങൾ',
    navInsights: 'കണക്കുകൾ',
    searchAtlas: 'തിരയുക',
    heroHeadline: 'ഇന്ത്യയിലെ മെട്രോ, റെയിൽ, ബസ് യാത്രാ ആസൂത്രണവും ടിക്കറ്റ് ബുക്കിംഗും',
    bookOfficialTicket: 'ഔദ്യോഗിക ടിക്കറ്റ് ബുക്ക് ചെയ്യുക',
    tripHotelPlanner: 'യാത്ര & ഹോട്ടൽ പ്ലാനർ',
    openStreetMapAtlas: 'ഓപ്പൺസ്ട്രീറ്റ്മാപ്പ് അറ്റ്ലസ്',
    locateMe: 'എന്റെ സ്ഥാനം',
    liveHelperTitle: 'സ്റ്റേഷനിലെത്താൻ വേണ്ട സമയവും പുറപ്പെടൽ അലേർട്ടും',
    timeToReach: 'സ്റ്റേഷനിലെത്താൻ സമയം',
    timeToLeaveNow: 'ഇപ്പോൾ പുറപ്പെടേണ്ട സമയമായി',
    upcomingCountdown: 'അടുത്ത സർവീസ് കൗണ്ട്ഡൗൺ',
    bookTicket: 'ടിക്കറ്റ് ബുക്ക് ചെയ്യുക',
    doorToDoorRouter: 'മൾട്ടി-മോഡൽ റൂട്ട് പ്ലാനർ',
    carbonSavingsTitle: 'കാർബൺ & യാത്രാ ചെലവ് ലാഭം',
  },
};

interface LanguageContextValue {
  lang: SupportedLang;
  setLang: (lang: SupportedLang) => void;
  t: (key: TranslationKey) => string;
  languages: LanguageMeta[];
}

const STORAGE_KEY = 'india_transit_atlas_lang_v1';

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<SupportedLang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as SupportedLang | null;
      if (saved && saved in TRANSLATIONS) return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  const setLang = (next: SupportedLang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = (key: TranslationKey) => TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key];

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, languages: SUPPORTED_LANGUAGES }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}
