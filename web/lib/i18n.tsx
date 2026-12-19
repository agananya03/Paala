"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Lang } from "./types";

export const en = {
  brand: "Paala",
  tagline: "Field-level frost warning for Indian farmers.",
  heroPitch: "Know tonight whether frost can hurt your crop, and what to do before it arrives.",
  setUpField: "Set up my field",
  seeRealFrostNight: "See a real frost night",
  whatNotTitle: "What Paala is not",
  whatNot1: "Not an official IMD warning.",
  whatNot2: "Not an insurance claim.",
  whatNot3: "Not a substitute for your KVK's advice.",
  language: "Language",
  hindi: "हिन्दी",
  english: "English",
  setupTitle: "Set up your field",
  setupIntro: "Pin your field, choose crop and power window, then link Telegram for voice alerts.",
  fieldName: "Field name",
  fieldNamePlaceholder: "Rameshwar's field",
  latitude: "Latitude",
  longitude: "Longitude",
  crop: "Crop",
  mustard: "Mustard",
  potato: "Potato",
  chickpea: "Chickpea",
  wheat: "Wheat",
  sowingDate: "Sowing date",
  powerWindowStart: "Power starts",
  powerWindowEnd: "Power ends",
  emailOptional: "Email (optional)",
  registerField: "Register field",
  registering: "Registering...",
  linkTelegram: "Link Telegram",
  telegramHint: "Open this link or scan the QR code to receive Hindi/English voice alerts.",
  openField: "Open tonight's dashboard",
  setupError: "Could not register the field. Check the details and try again.",
  mapHint: "Click the map to set your field location.",
  tonightTitle: "Tonight",
  loading: "Loading...",
  pending: "Tonight's forecast is not ready yet. Paala will check again soon.",
  loadError: "Could not load tonight's forecast.",
  dataOld: "Data is old: no advice right now.",
  level: "Risk level",
  none: "NONE",
  low: "LOW",
  medium: "MEDIUM",
  high: "HIGH",
  coldestAt: "Coldest around",
  nearCrop: "near the crop",
  frostChance: "Chance of frost",
  frostHours: "Frost hours",
  stage: "Crop stage",
  stageVegetative: "Vegetative",
  stageFlowering: "Flowering",
  stagePod: "Pod formation",
  stageMaturity: "Maturity",
  stageUnknown: "Stage",
  daysAfterSowing: "days after sowing",
  lastUpdated: "Last updated",
  advice: "Advice",
  irrigateLight: "Start light irrigation before",
  powerConflict: "Light irrigation is advised before {time}, but your power window comes too late. Contact your KVK.",
  watch: "Stay alert tonight; frost risk is low.",
  noAction: "No irrigation action needed tonight.",
  chartTitle: "Temperature and frost probability through the night",
  airTemp: "Air temp (2m)",
  canopyTemp: "Canopy temp",
  frostProb: "Frost chance",
  freezingLine: "0°C",
  backHome: "Home",
  replayTitle: "Replay a real frost night",
  replayIntro: "Short-range forecast as issued, with ERA5 observed minimum and uncertainty band.",
  replayPreset11: "11–12 Jan 2026",
  replayPreset24: "24–25 Jan 2026",
  replayPreset25: "25–26 Jan 2026",
  runReplay: "Run replay",
  running: "Running replay...",
  runFailed: "Replay failed. Please try again.",
  pollingTimeout: "Replay is still running. Please check again shortly.",
  observedMin: "Observed minimum (ERA5)",
  forecastErrorBand: "± forecast uncertainty (σ)",
  replayCaption: "Short-range forecast as issued. Observed minimum: ERA5 reanalysis (coarser than a station; often warmer on calm clear nights).",
  replayResult: "Replay result",
  night: "Night",
  replayNeedsOutput: "Waiting for replay output...",
  audioTitle: "Alert audio",
  playAudio: "Play alert audio",
  poweredBy: "Paala estimates frost risk from Open-Meteo forecasts. Open-Meteo data is CC BY 4.0.",
  errorGeneric: "Something went wrong.",
  errorFieldNotFound: "Field not found.",
  fieldIdLabel: "Field ID",
  footerDisclaimer: "This is an estimate, not an official IMD warning. Check with your KVK.",
  backToField: "Back to tonight",
  noOutput: "No output returned.",
  introKicker: "Fatehpur · Sikar · Rajasthan",
  introTitleSub: "A frost forecast for one field, not one district.",
  introBeatDistrict: "Meghdoot tells the district: frost is possible tonight.",
  introBeatField: "Paala tells one farmer at 5 PM: the flowering mustard in your field drops below 0 °C at 4 AM tonight.",
  introBeatAction: "Start light irrigation before 10 PM.",
  introBeatFrost: "By 4 AM, ice forms on the flowers.",
  introDemoNight: "Demo night 24–25 Jan 2026: IMD recorded −2.7 °C at Fatehpur.",
  introFieldTime: "Field time",
  introFieldLabel: "Your field · flowering mustard",
  introScroll: "Scroll to begin",
  introSkip: "Skip intro",
  introEnter: "Enter Paala",
  introReplay: "Replay intro",
  homeExample: "Example",
  introSceneLabel: "Animated night view: a mustard field near Fatehpur cools below 0 °C and frost forms on the flowers.",
} as const;

export type MessageKey = keyof typeof en;

export const hi: Record<MessageKey, string> = {
  brand: "पाला",
  tagline: "भारतीय किसानों के लिए खेत-स्तर की पाला चेतावनी।",
  heroPitch: "आज रात जानें कि आपकी फसल को पाला नुकसान पहुँचा सकता है या नहीं, और उससे पहले क्या करें।",
  setUpField: "मेरा खेत जोड़ें",
  seeRealFrostNight: "असली पाले वाली रात देखें",
  whatNotTitle: "पाला क्या नहीं है",
  whatNot1: "यह IMD की आधिकारिक चेतावनी नहीं है।",
  whatNot2: "यह बीमा दावा नहीं है।",
  whatNot3: "यह आपके KVK की सलाह का विकल्प नहीं है।",
  language: "भाषा",
  hindi: "हिन्दी",
  english: "English",
  setupTitle: "अपना खेत जोड़ें",
  setupIntro: "खेत का पिन चुनें, फसल और बिजली का समय भरें, फिर आवाज़ चेतावनी के लिए Telegram जोड़ें।",
  fieldName: "खेत का नाम",
  fieldNamePlaceholder: "रामेश्वर का खेत",
  latitude: "अक्षांश (Latitude)",
  longitude: "देशांतर (Longitude)",
  crop: "फसल",
  mustard: "सरसों",
  potato: "आलू",
  chickpea: "चना",
  wheat: "गेहूँ",
  sowingDate: "बुवाई की तारीख",
  powerWindowStart: "बिजली शुरू",
  powerWindowEnd: "बिजली बंद",
  emailOptional: "ईमेल (वैकल्पिक)",
  registerField: "खेत दर्ज करें",
  registering: "दर्ज हो रहा है...",
  linkTelegram: "Telegram जोड़ें",
  telegramHint: "आवाज़ और टेक्स्ट चेतावनी पाने के लिए यह लिंक खोलें या QR कोड स्कैन करें।",
  openField: "आज रात का डैशबोर्ड खोलें",
  setupError: "खेत दर्ज नहीं हो सका। जानकारी जाँचें और फिर कोशिश करें।",
  mapHint: "खेत की जगह चुनने के लिए नक्शे पर क्लिक करें।",
  tonightTitle: "आज रात",
  loading: "लोड हो रहा है...",
  pending: "आज रात का अनुमान अभी तैयार नहीं है। पाला जल्द फिर जाँच करेगा।",
  loadError: "आज रात का अनुमान लोड नहीं हो सका।",
  dataOld: "डेटा पुराना है: अभी कोई सलाह नहीं।",
  level: "जोखिम स्तर",
  none: "कोई नहीं",
  low: "कम",
  medium: "मध्यम",
  high: "उच्च",
  coldestAt: "सबसे ठंडा समय",
  nearCrop: "फसल के पास",
  frostChance: "पाले की संभावना",
  frostHours: "पाले के घंटे",
  stage: "फसल अवस्था",
  stageVegetative: "वानस्पतिक",
  stageFlowering: "फूल आना",
  stagePod: "फली बनना",
  stageMaturity: "पकना",
  stageUnknown: "अवस्था",
  daysAfterSowing: "बुवाई के दिन बाद",
  lastUpdated: "अंतिम अपडेट",
  advice: "सलाह",
  irrigateLight: "हल्की सिंचाई शुरू करें",
  powerConflict: "{time} से पहले हल्की सिंचाई की सलाह है, लेकिन आपकी बिजली विंडो बहुत देर से है। अपने KVK से संपर्क करें।",
  watch: "आज रात सतर्क रहें; पाले का जोखिम कम है।",
  noAction: "आज रात सिंचाई की जरूरत नहीं है।",
  chartTitle: "रात भर तापमान और पाले की संभावना",
  airTemp: "हवा का तापमान (2m)",
  canopyTemp: "फसल का तापमान",
  frostProb: "पाले की संभावना",
  freezingLine: "0°C",
  backHome: "होम",
  replayTitle: "असली पाले वाली रात दोहराएँ",
  replayIntro: "जारी किया गया अल्पकालिक अनुमान, ERA5 देखे गए न्यूनतम और अनिश्चितता बैंड के साथ।",
  replayPreset11: "11–12 जनवरी 2026",
  replayPreset24: "24–25 जनवरी 2026",
  replayPreset25: "25–26 जनवरी 2026",
  runReplay: "रीप्ले चलाएँ",
  running: "रीप्ले चल रहा है...",
  runFailed: "रीप्ले विफल रहा। कृपया फिर कोशिश करें।",
  pollingTimeout: "रीप्ले अभी चल रहा है। कृपया थोड़ी देर बाद देखें।",
  observedMin: "देखा गया न्यूनतम (ERA5)",
  forecastErrorBand: "± अनुमान अनिश्चितता (σ)",
  replayCaption: "जारी किया गया अल्पकालिक अनुमान। देखा गया न्यूनतम: ERA5 पुनर्विश्लेषण (स्टेशन से मोटा; शांत साफ रातों में अक्सर गर्म)।",
  replayResult: "रीप्ले परिणाम",
  night: "रात",
  replayNeedsOutput: "रीप्ले आउटपुट की प्रतीक्षा...",
  audioTitle: "चेतावनी ऑडियो",
  playAudio: "चेतावनी ऑडियो चलाएँ",
  poweredBy: "पाला Open-Meteo अनुमानों से पाले का जोखिम आँकता है। Open-Meteo डेटा CC BY 4.0 है।",
  errorGeneric: "कुछ गलत हो गया।",
  errorFieldNotFound: "खेत नहीं मिला।",
  fieldIdLabel: "खेत आईडी",
  footerDisclaimer: "यह एक अनुमान है, IMD की आधिकारिक चेतावनी नहीं। अपने KVK से पुष्टि करें।",
  backToField: "आज रात पर वापस",
  noOutput: "कोई आउटपुट नहीं मिला।",
  introKicker: "फतेहपुर · सीकर · राजस्थान",
  introTitleSub: "एक ज़िले के लिए नहीं, एक खेत के लिए पाले का अनुमान।",
  introBeatDistrict: "मेघदूत ज़िले को बताता है: आज रात पाला पड़ सकता है।",
  introBeatField: "पाला एक किसान को शाम 5 बजे बताता है: आज रात 4 बजे आपके खेत की फूलों वाली सरसों 0 °C से नीचे जाएगी।",
  introBeatAction: "रात 10 बजे से पहले हल्की सिंचाई शुरू करें।",
  introBeatFrost: "सुबह 4 बजे तक फूलों पर बर्फ़ जमने लगती है।",
  introDemoNight: "डेमो रात 24–25 जनवरी 2026: IMD ने फतेहपुर में −2.7 °C दर्ज किया।",
  introFieldTime: "खेत का समय",
  introFieldLabel: "आपका खेत · फूलों वाली सरसों",
  introScroll: "शुरू करने के लिए स्क्रॉल करें",
  introSkip: "इंट्रो छोड़ें",
  introEnter: "पाला में आगे बढ़ें",
  introReplay: "इंट्रो फिर से देखें",
  homeExample: "उदाहरण",
  introSceneLabel: "रात का एनिमेटेड दृश्य: फतेहपुर के पास सरसों का खेत 0 °C से नीचे ठंडा होता है और फूलों पर पाला जमता है।",
};

const dictionaries: Record<Lang, Record<MessageKey, string>> = { en, hi };

interface LanguageContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children, initialLang = "hi" }: { children: ReactNode; initialLang?: Lang }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    try {
      const stored = typeof window !== "undefined" ? window.localStorage?.getItem("paala.lang") : null;
      if (stored === "hi" || stored === "en") setLangState(stored);
    } catch {
      // ignore storage failures (private mode, tests, etc.)
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem("paala.lang", next);
    } catch {
      // ignore storage failures
    }
  };

  const value = useMemo<LanguageContextValue>(() => {
    const dictionary = dictionaries[lang];
    return {
      lang,
      setLang,
      t: (key, vars) => {
        let text = dictionary[key] ?? en[key] ?? key;
        if (vars) {
          for (const [name, val] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(val));
        }
        return text;
      },
    };
  }, [lang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}
