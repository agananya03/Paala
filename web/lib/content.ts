// Long-form page copy (How it works, Frost guide, Help, Track record), Hindi and English.
// Short UI labels live in i18n.tsx; this file holds paragraphs and lists. The SiteContent type makes
// both languages carry the same sections, so a page can never show half a translation.
//
// Every factual claim here is either Paala's own measured result (docs/model.md, model/tools/*_report.md)
// or cited in `sources`. Keep it that way: no yield-saved numbers, no unverified agronomy.

import type { Lang } from "./types";

export interface Step {
  title: string;
  body: string;
}

export interface Source {
  label: string;
  url: string;
}

export interface SiteContent {
  how: {
    title: string;
    intro: string;
    steps: Step[];
    checkedTitle: string;
    checked: string[];
    notYetTitle: string;
    notYet: string[];
    dataTitle: string;
    data: Step[];
  };
  guide: {
    title: string;
    intro: string;
    sections: { title: string; points: string[] }[];
    contactTitle: string;
    contact: string[];
    sourcesTitle: string;
    sources: Source[];
    disclaimer: string;
  };
  help: {
    title: string;
    intro: string;
    faqs: { q: string; a: string }[];
    privacyTitle: string;
    privacy: string[];
  };
  record: {
    title: string;
    intro: string;
    caveat: string;
    headline: (caught: number, frost: number, appCaught: number) => string;
    paalaLabel: string;
    appLabel: string;
    caughtLabel: string;
    falseLabel: string;
    missedLabel: string;
    perWinterNote: (falsePerSeason: string, missedPerSeason: string) => string;
    valueTitle: string;
    valueBody: (paala: string, app: string) => string;
    stationsTitle: string;
    stationsNote: string;
    nightsTitle: string;
    filterAll: string;
    filterStation: string;
    colNight: string;
    colStation: string;
    colApp: string;
    colRisk: string;
    colObserved: string;
    colResult: string;
    showMore: string;
    noRows: string;
    howTitle: string;
    how: string[];
  };
}

const en: SiteContent = {
  how: {
    title: "How Paala works",
    intro:
      "Every evening Paala turns free weather forecasts into one decision for your field: is frost likely to reach the crop tonight, and if so, what to do and by when.",
    steps: [
      {
        title: "Check the weather near your field",
        body: "Each afternoon Paala compares several weather forecasts for your location. If they disagree, the outlook is less certain.",
      },
      {
        title: "Check for local cold spots",
        body: "On clear, still nights, the forecast can be warmer than the temperature recorded nearby. Paala uses readings from past winters to adjust for that difference.",
      },
      {
        title: "Estimate how cold the leaves could get",
        body: "Weather services measure air temperature above the ground. On clear nights the leaves can be colder. Wind, cloud cover, humidity and soil conditions help estimate the difference.",
      },
      {
        title: "Check how far the crop has grown",
        body: "Your sowing date helps estimate the growth stage. For mustard, frost is especially damaging when flowers and young pods are forming.",
      },
      {
        title: "Check when the pump can run",
        body: "Paala checks the next two nights as well as tonight. If it recommends irrigation, it compares the latest start time with your electricity hours and flags a conflict.",
      },
      {
        title: "Read or hear the warning",
        body: "Open your field and tap Listen. If you set up alerts, you can also receive a message or a call.",
      },
      {
        title: "Compare the warning with what you saw",
        body: "After 8 AM, open Past nights to record whether you saw frost and what you did. You can compare your report with the forecast.",
      },
    ],
    checkedTitle: "What has been checked",
    checked: [
      "Air-temperature forecasts, tested on winters and stations the model never trained on.",
      "The 20% warning rule, on held-out nights: about half the value of a perfect forecast, versus almost none from reading the weather app's number.",
      "The whole pipeline, with more than 300 automated tests and fixed data contracts between every step.",
    ],
    notYetTitle: "What is not proven yet",
    notYet: [
      "Crop temperature has never been measured in a field. The air-to-crop step uses physics with assumed constants.",
      "Fatehpur's own correction rests on about 15 press-reported cold mornings, from thermometers that disagree by up to 3 °C.",
      "How much one light irrigation saves is an assumption (half the loss). No mustard study was found.",
      "No farmer has used Paala yet. The morning check-in is how it will learn.",
    ],
    dataTitle: "Where the data comes from",
    data: [
      { title: "Open-Meteo", body: "Forecasts and past forecasts (CC BY 4.0)." },
      { title: "NOAA ISD", body: "Hourly IMD station observations used to train and test the correction." },
      { title: "IMD bulletins and press reports", body: "Cold mornings at Fatehpur, kept separate and labelled by source." },
      { title: "Amazon Polly, Bedrock, Twilio", body: "Hindi voice, simpler wording, and phone calls." },
    ],
  },
  guide: {
    title: "Frost guide for mustard",
    intro: "What a frost night looks like, what Paala's advice means, and what to do the morning after.",
    sections: [
      {
        title: "When frost is likely",
        points: [
          "A clear sky, little wind and dry air, usually after a cold day. Clouds and wind keep the ground warm.",
          "The coldest time is just before sunrise, often around 5 AM.",
          "Leaves can be a few degrees (often 2–4 °C) colder than the temperature the weather app shows, because the app gives air temperature 2 m above the ground.",
        ],
      },
      {
        title: "When mustard is most at risk",
        points: [
          "Flowering and pod forming. Frost then can kill flowers and young pods.",
          "Paala works out the stage from your sowing date. If the date in Settings is wrong, correct it there.",
        ],
      },
      {
        title: "Before the cold night",
        points: [
          "Moist soil stores more of the day's heat and gives it back at night. Dry, loose soil cools faster (FAO).",
          "A day or two before a frost night, wet dry soil and let it drain: FAO advises keeping the top 30 cm moist but not waterlogged. Paala sends a “get the soil ready” message when it sees a risky night ahead.",
          "If Paala warns on the night itself, a light irrigation within your power hours, before the time it gives, is the protection it plans for.",
          "Do not flood the field. A light watering is enough.",
          "Ask your Krishi Vigyan Kendra before using any spray against frost.",
        ],
      },
      {
        title: "The morning after",
        points: [
          "Look at the flowers and young pods over the next 2–3 days.",
          "Report what you saw in Past nights or reply to the Telegram check-in.",
          "For heavy damage, keep photos and inform the patwari or tehsil. Photos sent to Paala are not an insurance or compensation claim.",
        ],
      },
    ],
    contactTitle: "Who to ask",
    contact: [
      "Your nearest Krishi Vigyan Kendra (KVK). Fatehpur-Shekhawati has one, run by SKNAU Jobner.",
      "Kisan Call Centre: 1800-180-1551 (toll-free).",
    ],
    sourcesTitle: "Sources",
    sources: [
      { label: "FAO: Frost Protection – fundamentals, practice and economics (2005)", url: "https://www.fao.org/4/y7223e/y7223e00.htm" },
      { label: "IMD: cold wave criteria (minimum ≤ 4 °C in the plains)", url: "https://mausam.imd.gov.in/" },
    ],
    disclaimer: "Paala is not an official IMD warning. When IMD or your KVK says something different, follow them.",
  },
  help: {
    title: "Help",
    intro: "Common questions about alerts, calls and your data.",
    faqs: [
      {
        q: "How do I get alerts on Telegram?",
        a: "After setting up your field, scan the QR code or open the link, and press Start in Telegram. You can also find the link in your field's Settings.",
      },
      {
        q: "How do phone calls work?",
        a: "Add your mobile number in Settings and tick “call me”. On a medium or high risk evening Paala calls and reads the alert. Press 1 to hear it again, 2 if you will irrigate, 9 to stop calls. “Call me now to test” rings you once. In this demo, calls only reach numbers added to Paala's trial calling account.",
      },
      {
        q: "Paala warned me and no frost came. Why?",
        a: "Weather can change after a warning and neighbouring fields can cool differently. A warning means frost is possible. Check the latest forecast before deciding what to do.",
      },
      {
        q: "Why does Paala ask me questions in the morning?",
        a: "Open Past nights after 8 AM. Record what you saw and what you did so you can compare it with the warning. These reports do not automatically retrain the model.",
      },
      {
        q: "How do I stop alerts?",
        a: "Calls: press 9 during a call, or untick calls in Settings. Telegram: block or mute the Paala bot in Telegram.",
      },
      {
        q: "Is this an official warning?",
        a: "No. Paala is a free tool built on open forecasts. IMD and your KVK remain the official sources.",
      },
    ],
    privacyTitle: "What Paala stores",
    privacy: [
      "Your field: name, location, crop, sowing date, power hours, language.",
      "Only if you give them: email, mobile number and whether you agreed to calls; your Telegram chat after you press Start.",
      "Alerts sent, your morning answers, and photo references (the photos stay on Telegram).",
      "Voice files are deleted after 30 days. Your saved fields belong to your account. This browser remembers your selected city and display preferences.",
    ],
  },
  record: {
    title: "Track record",
    intro:
      "What Paala would have said on past winter nights it never trained on, next to what actually happened, including the misses and false alarms.",
    caveat:
      "Checked against the minimum air temperature at IMD weather stations (frost night = 4 °C or colder at 2 m, IMD's cold-wave line). This is not crop temperature in a field.",
    headline: (caught, frost, appCaught) =>
      `On ${frost} frost nights, Paala warned on ${caught}. The weather app's own number warned on ${appCaught}.`,
    paalaLabel: "Paala (risk ≥ 20%)",
    appLabel: "Weather app (forecast ≤ 4 °C)",
    caughtLabel: "Warned, frost came",
    falseLabel: "Warned, no frost",
    missedLabel: "Frost, no warning",
    perWinterNote: (f, m) => `Per station per winter: ${f} false alarms and ${m} missed frost nights.`,
    valueTitle: "Is it worth acting on?",
    valueBody: (paala, app) =>
      `Counting the cost of an irrigation against the crop it saves, acting on Paala's warnings captures ${paala} of what a perfect forecast would. Acting on the weather app's number captures ${app}.`,
    stationsTitle: "By station",
    stationsNote: "Frost nights at each station, and how many Paala warned on.",
    nightsTitle: "Every warned or frost night",
    filterAll: "All",
    filterStation: "Station",
    colNight: "Night",
    colStation: "Station",
    colApp: "App said",
    colRisk: "Paala risk",
    colObserved: "Measured",
    colResult: "Paala",
    showMore: "Show more",
    noRows: "No nights match.",
    howTitle: "How this was tested",
    how: [
      "The correction was fitted only on earlier nights, then scored on nights it had never seen, at the lead time Paala really uses (the evening before).",
      "Same 20% rule as the live service. No night was picked by hand.",
      "Data: NOAA ISD observations and Open-Meteo past forecasts. Code: model/tools/track_record.py.",
    ],
  },
};

const hi: SiteContent = {
  how: {
    title: "पाला कैसे काम करता है",
    intro:
      "हर शाम पाला मुफ़्त मौसम अनुमानों को आपके खेत के लिए एक फ़ैसले में बदलता है: क्या आज रात पाला फसल तक पहुँच सकता है, और अगर हाँ, तो क्या करें और कब तक।",
    steps: [
      {
        title: "खेत के पास का मौसम देखें",
        body: "हर दोपहर पाला आपके खेत की जगह के लिए कई मौसम अनुमानों की तुलना करता है। अगर उनमें बड़ा फ़र्क है, तो अनुमान कम पक्का है।",
      },
      {
        title: "पिछली सर्दियों से तुलना करें",
        body: "साफ़ आसमान और कम हवा वाली रातों में कई बार अनुमान से ज़्यादा ठंड पड़ती है। पाला पुरानी रातों के माप देखकर इस फ़र्क को ध्यान में रखता है।",
      },
      {
        title: "पत्तों पर कितनी ठंड होगी?",
        body: "मौसम का तापमान ज़मीन से ऊपर की हवा का होता है। पत्ते इससे ज़्यादा ठंडे हो सकते हैं। पाला हवा, बादल, नमी और मिट्टी की मदद से इसका अंदाज़ा लगाता है।",
      },
      {
        title: "फसल कितनी बढ़ी है?",
        body: "बुवाई की तारीख से पता चलता है कि फसल कितनी बढ़ी होगी। सरसों में फूल और छोटी फलियाँ आने पर पाले का नुकसान ज़्यादा हो सकता है।",
      },
      {
        title: "पंप चलाने का समय देखें",
        body: "पाला आज रात के साथ अगली दो रातों का मौसम भी देखता है। सिंचाई की ज़रूरत हो तो पाला बताता है कि बिजली समय पर मिलेगी या नहीं।",
      },
      {
        title: "सलाह पढ़ें या सुनें",
        body: "अपना खेत खोलें और सुनें दबाएँ। अगर आपने सूचनाएँ चालू की हैं तो आपको संदेश या फ़ोन भी आ सकता है।",
      },
      {
        title: "सुबह का हाल दर्ज करें",
        body: "सुबह 8 बजे के बाद पिछली रातें खोलें। बताएं कि पाला पड़ा या नहीं और आपने क्या किया। अपना जवाब और उस रात का अनुमान साथ देखें।",
      },
    ],
    checkedTitle: "क्या जाँचा गया है",
    checked: [
      "हवा के तापमान के अनुमान, उन सर्दियों और स्टेशनों पर जिन पर मॉडल ने कभी सीखा नहीं।",
      "20% वाला चेतावनी नियम, अलग रखी गई रातों पर: एक बिल्कुल सही अनुमान का लगभग आधा फ़ायदा, जबकि मौसम ऐप का अंक पढ़ने से लगभग कुछ नहीं।",
      "पूरी प्रणाली, 300 से ज़्यादा स्वचालित जाँचों और हर कदम के बीच तय डेटा नियमों के साथ।",
    ],
    notYetTitle: "क्या अभी साबित नहीं है",
    notYet: [
      "फसल का तापमान खेत में कभी मापा नहीं गया। हवा से फसल वाला कदम मान लिए गए स्थिरांकों वाली भौतिकी है।",
      "फतेहपुर का अपना सुधार अख़बारों में छपी लगभग 15 ठंडी सुबहों पर टिका है, जिनके थर्मामीटर 3 °C तक अलग थे।",
      "एक हल्की सिंचाई कितना बचाती है, यह एक अनुमान है (नुकसान का आधा)। सरसों पर कोई अध्ययन नहीं मिला।",
      "अभी तक किसी किसान ने पाला इस्तेमाल नहीं किया है। सुबह के सवाल से ही यह सीखेगा।",
    ],
    dataTitle: "डेटा कहाँ से आता है",
    data: [
      { title: "Open-Meteo", body: "मौसम अनुमान और पुराने अनुमान (CC BY 4.0)।" },
      { title: "NOAA ISD", body: "IMD स्टेशनों के घंटेवार माप, जिनसे सुधार सीखा और परखा गया।" },
      { title: "IMD बुलेटिन और अख़बार", body: "फतेहपुर की ठंडी सुबहें, स्रोत के साथ अलग रखी गई।" },
      { title: "Amazon Polly, Bedrock, Twilio", body: "हिंदी आवाज़, आसान शब्द और फ़ोन कॉल।" },
    ],
  },
  guide: {
    title: "सरसों के लिए पाले से बचाव",
    intro: "पाले की रात कैसी होती है, पाला की सलाह का क्या मतलब है, और अगली सुबह क्या करें।",
    sections: [
      {
        title: "पाला कब पड़ता है",
        points: [
          "साफ़ आसमान, कम हवा और सूखी हवा, अक्सर ठंडे दिन के बाद। बादल और हवा ज़मीन को गरम रखते हैं।",
          "सबसे ठंडा समय सूरज निकलने से ठीक पहले होता है, अक्सर सुबह 5 बजे के आसपास।",
          "पत्तियाँ मौसम ऐप के तापमान से कुछ डिग्री (अक्सर 2–4 °C) ज़्यादा ठंडी हो सकती हैं, क्योंकि ऐप ज़मीन से 2 मीटर ऊपर हवा का तापमान बताता है।",
        ],
      },
      {
        title: "सरसों को सबसे ज़्यादा खतरा कब",
        points: [
          "फूल और फली बनते समय। तब पाला फूल और छोटी फलियाँ मार सकता है।",
          "पाला बुवाई की तारीख से अवस्था निकालता है। अगर सेटिंग में तारीख गलत है, तो वहाँ ठीक करें।",
        ],
      },
      {
        title: "ठंडी रात से पहले",
        points: [
          "नम मिट्टी दिन की ज़्यादा गर्मी जमा करती है और रात में लौटाती है। सूखी, भुरभुरी मिट्टी जल्दी ठंडी होती है (FAO)।",
          "पाले की रात से एक-दो दिन पहले सूखी मिट्टी को गीला करें और पानी नीचे बैठने दें: FAO कहता है ऊपर की 30 सेमी मिट्टी नम रहे, पर पानी भरा न हो। आगे खतरनाक रात दिखने पर पाला “मिट्टी तैयार करें” संदेश भेजता है।",
          "उसी रात पाला चेतावनी दे, तो बिजली के समय में, बताए समय से पहले हल्की सिंचाई ही वह बचाव है जिसकी वह योजना बनाता है।",
          "खेत में पानी न भरें। हल्की सिंचाई काफ़ी है।",
          "पाले के खिलाफ़ कोई भी छिड़काव करने से पहले अपने कृषि विज्ञान केंद्र से पूछें।",
        ],
      },
      {
        title: "अगली सुबह",
        points: [
          "अगले 2–3 दिन फूलों और छोटी फलियों को देखें।",
          "सुबह पिछली रातें खोलकर या Telegram पर बताएं कि पाला पड़ा या नहीं।",
          "भारी नुकसान हो तो फ़ोटो रखें और पटवारी या तहसील को बताएँ। पाला को भेजी फ़ोटो बीमा या मुआवज़े का दावा नहीं है।",
        ],
      },
    ],
    contactTitle: "किससे पूछें",
    contact: [
      "आपका नज़दीकी कृषि विज्ञान केंद्र (KVK)। फतेहपुर-शेखावाटी में एक है, जिसे SKNAU जोबनेर चलाता है।",
      "किसान कॉल सेंटर: 1800-180-1551 (मुफ़्त)।",
    ],
    sourcesTitle: "स्रोत",
    sources: [
      { label: "FAO: Frost Protection – fundamentals, practice and economics (2005)", url: "https://www.fao.org/4/y7223e/y7223e00.htm" },
      { label: "IMD: शीत लहर के मानदंड (मैदान में न्यूनतम ≤ 4 °C)", url: "https://mausam.imd.gov.in/" },
    ],
    disclaimer: "पाला IMD की आधिकारिक चेतावनी नहीं है। IMD या आपका KVK कुछ और कहे, तो उनकी मानें।",
  },
  help: {
    title: "मदद",
    intro: "चेतावनी, कॉल और आपके डेटा के बारे में आम सवाल।",
    faqs: [
      {
        q: "Telegram पर चेतावनी कैसे पाऊँ?",
        a: "खेत जोड़ने के बाद QR कोड स्कैन करें या लिंक खोलें, और Telegram में Start दबाएँ। लिंक आपके खेत की सेटिंग में भी है।",
      },
      {
        q: "फ़ोन कॉल कैसे काम करती है?",
        a: "सेटिंग में अपना मोबाइल नंबर डालें और “कॉल करें” पर टिक करें। मध्यम या ज़्यादा खतरे की शाम पाला कॉल करके चेतावनी पढ़ता है। दोबारा सुनने के लिए 1, सिंचाई करेंगे तो 2, कॉल बंद करने के लिए 9 दबाएँ। “टेस्ट के लिए अभी कॉल करें” एक बार कॉल करता है। इस डेमो में कॉल सिर्फ़ उन नंबरों पर जाती है जो पाला के ट्रायल कॉल खाते में जुड़े हैं।",
      },
      {
        q: "पाला ने चेताया और पाला नहीं पड़ा। क्यों?",
        a: "चेतावनी के बाद मौसम बदल सकता है। पास के दो खेतों में भी ठंड अलग हो सकती है। चेतावनी का मतलब है कि पाला पड़ सकता है। कोई कदम उठाने से पहले ताज़ा अनुमान देखें।",
      },
      {
        q: "पाला सुबह सवाल क्यों पूछता है?",
        a: "सुबह 8 बजे के बाद पिछली रातें खोलें। वहाँ लिखें कि पाला पड़ा या नहीं और आपने क्या किया। फिर आप उस रात की सलाह और खेत का हाल साथ देख पाएँगे।",
      },
      {
        q: "चेतावनी बंद कैसे करें?",
        a: "कॉल: कॉल के दौरान 9 दबाएँ, या सेटिंग में कॉल का टिक हटाएँ। Telegram: Telegram में पाला बॉट को ब्लॉक या म्यूट करें।",
      },
      {
        q: "क्या यह आधिकारिक चेतावनी है?",
        a: "नहीं। पाला खुले मौसम अनुमानों पर बना एक मुफ़्त साधन है। आधिकारिक स्रोत IMD और आपका KVK ही हैं।",
      },
    ],
    privacyTitle: "पाला क्या रखता है",
    privacy: [
      "आपका खेत: नाम, जगह, फसल, बुवाई की तारीख, बिजली के घंटे, भाषा।",
      "सिर्फ़ अगर आप दें: ईमेल, मोबाइल नंबर और कॉल की सहमति; Start दबाने के बाद आपकी Telegram चैट।",
      "भेजी गई चेतावनियाँ, सुबह के जवाब, और फ़ोटो के संदर्भ (फ़ोटो Telegram पर ही रहती हैं)।",
      "आवाज़ की फ़ाइलें 30 दिन बाद मिट जाती हैं। खेत आपके खाते से जुड़े हैं। इस ब्राउज़र में चुना हुआ शहर और स्क्रीन की सेटिंग याद रहती है।",
    ],
  },
  record: {
    title: "हमारा रिकॉर्ड",
    intro:
      "पिछली सर्दियों की उन रातों पर पाला क्या कहता, जिन पर उसने कभी सीखा नहीं, और असल में क्या हुआ। चूकी हुई रातें और गलत चेतावनियाँ भी।",
    caveat:
      "IMD मौसम स्टेशनों के न्यूनतम हवा के तापमान से जाँचा गया (पाले की रात = 2 मीटर पर 4 °C या उससे ठंडा, IMD की शीत लहर रेखा)। यह खेत में फसल का तापमान नहीं है।",
    headline: (caught, frost, appCaught) =>
      `${frost} पाले की रातों में से पाला ने ${caught} पर चेताया। मौसम ऐप के अपने अंक ने ${appCaught} पर।`,
    paalaLabel: "पाला (खतरा ≥ 20%)",
    appLabel: "मौसम ऐप (अनुमान ≤ 4 °C)",
    caughtLabel: "चेताया, पाला पड़ा",
    falseLabel: "चेताया, पाला नहीं",
    missedLabel: "पाला पड़ा, चेतावनी नहीं",
    perWinterNote: (f, m) => `हर स्टेशन पर हर सर्दी: ${f} गलत चेतावनियाँ और ${m} चूकी हुई पाले की रातें।`,
    valueTitle: "क्या इस पर अमल करना फ़ायदेमंद है?",
    valueBody: (paala, app) =>
      `सिंचाई के खर्च को बचने वाली फसल से तौलें, तो पाला की चेतावनी पर अमल करने से एक बिल्कुल सही अनुमान का ${paala} फ़ायदा मिलता है। मौसम ऐप के अंक पर अमल करने से ${app}।`,
    stationsTitle: "स्टेशन के हिसाब से",
    stationsNote: "हर स्टेशन पर पाले की रातें, और उनमें से कितनी पर पाला ने चेताया।",
    nightsTitle: "हर चेतावनी या पाले की रात",
    filterAll: "सभी",
    filterStation: "स्टेशन",
    colNight: "रात",
    colStation: "स्टेशन",
    colApp: "ऐप ने कहा",
    colRisk: "पाला का खतरा",
    colObserved: "मापा गया",
    colResult: "पाला",
    showMore: "और दिखाएँ",
    noRows: "कोई रात नहीं मिली।",
    howTitle: "यह कैसे जाँचा गया",
    how: [
      "सुधार सिर्फ़ पहले की रातों पर सीखा गया, फिर उन रातों पर परखा गया जो उसने कभी नहीं देखीं, उसी समय-सीमा पर जो पाला असल में इस्तेमाल करता है (एक शाम पहले)।",
      "वही 20% नियम जो असली सेवा में है। कोई रात हाथ से नहीं चुनी गई।",
      "डेटा: NOAA ISD माप और Open-Meteo के पुराने अनुमान। कोड: model/tools/track_record.py।",
    ],
  },
};

export const CONTENT: Record<Lang, SiteContent> = { en, hi };
