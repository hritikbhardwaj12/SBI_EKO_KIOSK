// Notice strings: the delay notice and the names of the system senders (AI agents, helpdesk, operator).
// Merges per language, so it does not replace the strings in the other i18n-flow files.
(function () {
  window.I18N_FLOW = window.I18N_FLOW || {};
  var NEW = {
    en: {
      ntf_sla_title: "Your request is taking longer than expected",
      ntf_sla_msg: "Your request {id} at {csp} has passed {m} minutes. The CSP operator has been alerted and it is being handled first. You do not need to submit it again.",
      sender_cash_agent: "AI Cash Agent", sender_avail_agent: "AI Availability Agent", sender_closure_agent: "AI Closure Agent",
      sender_helpdesk: "SBI Eko Central Helpdesk", sender_operator: "CSP Operator"
    },
    hi: {
      ntf_sla_title: "आपका अनुरोध अपेक्षा से अधिक समय ले रहा है",
      ntf_sla_msg: "{csp} पर आपका अनुरोध {id} {m} मिनट से अधिक हो गया है। CSP ऑपरेटर को सूचित कर दिया गया है और इसे पहले संभाला जा रहा है। आपको दोबारा अनुरोध भेजने की ज़रूरत नहीं है।",
      sender_cash_agent: "AI कैश एजेंट", sender_avail_agent: "AI उपलब्धता एजेंट", sender_closure_agent: "AI क्लोज़र एजेंट",
      sender_helpdesk: "SBI Eko केंद्रीय हेल्पडेस्क", sender_operator: "CSP ऑपरेटर"
    },
    bn: {
      ntf_sla_title: "আপনার অনুরোধে প্রত্যাশার চেয়ে বেশি সময় লাগছে",
      ntf_sla_msg: "{csp}-এ আপনার অনুরোধ {id} {m} মিনিট পেরিয়ে গেছে। CSP অপারেটরকে জানানো হয়েছে এবং আগে এটি দেখা হচ্ছে। আপনাকে আবার জমা দিতে হবে না।",
      sender_cash_agent: "AI ক্যাশ এজেন্ট", sender_avail_agent: "AI উপলব্ধতা এজেন্ট", sender_closure_agent: "AI ক্লোজার এজেন্ট",
      sender_helpdesk: "SBI Eko কেন্দ্রীয় হেল্পডেস্ক", sender_operator: "CSP অপারেটর"
    },
    mr: {
      ntf_sla_title: "तुमच्या विनंतीला अपेक्षेपेक्षा जास्त वेळ लागत आहे",
      ntf_sla_msg: "{csp} येथे तुमची विनंती {id} ला {m} मिनिटे झाली आहेत. CSP ऑपरेटरला सूचित केले आहे आणि ती आधी हाताळली जात आहे. तुम्हाला पुन्हा सादर करण्याची गरज नाही.",
      sender_cash_agent: "AI कॅश एजंट", sender_avail_agent: "AI उपलब्धता एजंट", sender_closure_agent: "AI बंद एजंट",
      sender_helpdesk: "SBI Eko केंद्रीय हेल्पडेस्क", sender_operator: "CSP ऑपरेटर"
    },
    te: {
      ntf_sla_title: "మీ అభ్యర్థనకు అనుకున్నదానికంటే ఎక్కువ సమయం పడుతోంది",
      ntf_sla_msg: "{csp} వద్ద మీ అభ్యర్థన {id} {m} నిమిషాలు దాటింది. CSP ఆపరేటర్‌కు తెలియజేయబడింది, దీనిని ముందుగా చూస్తున్నారు. మీరు మళ్లీ సమర్పించాల్సిన అవసరం లేదు.",
      sender_cash_agent: "AI క్యాష్ ఏజెంట్", sender_avail_agent: "AI లభ్యత ఏజెంట్", sender_closure_agent: "AI మూసివేత ఏజెంట్",
      sender_helpdesk: "SBI Eko సెంట్రల్ హెల్ప్‌డెస్క్", sender_operator: "CSP ఆపరేటర్"
    },
    ta: {
      ntf_sla_title: "உங்கள் கோரிக்கைக்கு எதிர்பார்த்ததை விட அதிக நேரம் ஆகிறது",
      ntf_sla_msg: "{csp} இல் உங்கள் கோரிக்கை {id} {m} நிமிடங்களைக் கடந்துவிட்டது. CSP ஆபரேட்டருக்கு தெரிவிக்கப்பட்டுள்ளது, இது முதலில் கையாளப்படுகிறது. நீங்கள் மீண்டும் சமர்ப்பிக்க வேண்டியதில்லை.",
      sender_cash_agent: "AI பணம் முகவர்", sender_avail_agent: "AI கிடைப்பு முகவர்", sender_closure_agent: "AI மூடல் முகவர்",
      sender_helpdesk: "SBI Eko மைய உதவி மையம்", sender_operator: "CSP ஆபரேட்டர்"
    },
    gu: {
      ntf_sla_title: "તમારી વિનંતીમાં અપેક્ષા કરતાં વધુ સમય લાગી રહ્યો છે",
      ntf_sla_msg: "{csp} ખાતે તમારી વિનંતી {id} {m} મિનિટ વીતી ગઈ છે. CSP ઓપરેટરને જાણ કરવામાં આવી છે અને તેને પ્રાથમિકતાથી સંભાળવામાં આવી રહી છે. તમારે ફરીથી સબમિટ કરવાની જરૂર નથી.",
      sender_cash_agent: "AI કૅશ એજન્ટ", sender_avail_agent: "AI ઉપલબ્ધતા એજન્ટ", sender_closure_agent: "AI બંધ થવાનો એજન્ટ",
      sender_helpdesk: "SBI Eko કેન્દ્રીય હેલ્પડેસ્ક", sender_operator: "CSP ઓપરેટર"
    },
    kn: {
      ntf_sla_title: "ನಿಮ್ಮ ವಿನಂತಿಗೆ ನಿರೀಕ್ಷೆಗಿಂತ ಹೆಚ್ಚು ಸಮಯ ತೆಗೆದುಕೊಳ್ಳುತ್ತಿದೆ",
      ntf_sla_msg: "{csp} ನಲ್ಲಿ ನಿಮ್ಮ ವಿನಂತಿ {id} {m} ನಿಮಿಷಗಳನ್ನು ದಾಟಿದೆ. CSP ಆಪರೇಟರ್‌ಗೆ ತಿಳಿಸಲಾಗಿದೆ ಮತ್ತು ಅದನ್ನು ಮೊದಲು ನಿರ್ವಹಿಸಲಾಗುತ್ತಿದೆ. ನೀವು ಮತ್ತೆ ಸಲ್ಲಿಸುವ ಅಗತ್ಯವಿಲ್ಲ.",
      sender_cash_agent: "AI ನಗದು ಏಜೆಂಟ್", sender_avail_agent: "AI ಲಭ್ಯತೆ ಏಜೆಂಟ್", sender_closure_agent: "AI ಮುಚ್ಚುವಿಕೆ ಏಜೆಂಟ್",
      sender_helpdesk: "SBI Eko ಕೇಂದ್ರ ಹೆಲ್ಪ್‌ಡೆಸ್ಕ್", sender_operator: "CSP ಆಪರೇಟರ್"
    },
    ml: {
      ntf_sla_title: "നിങ്ങളുടെ അപേക്ഷയ്ക്ക് പ്രതീക്ഷിച്ചതിലും കൂടുതൽ സമയമെടുക്കുന്നു",
      ntf_sla_msg: "{csp} ലെ നിങ്ങളുടെ അപേക്ഷ {id} {m} മിനിറ്റ് കഴിഞ്ഞു. CSP ഓപ്പറേറ്ററെ അറിയിച്ചിട്ടുണ്ട്, ഇത് ആദ്യം പരിഗണിക്കുന്നു. നിങ്ങൾ വീണ്ടും സമർപ്പിക്കേണ്ടതില്ല.",
      sender_cash_agent: "AI ക്യാഷ് ഏജന്റ്", sender_avail_agent: "AI ലഭ്യത ഏജന്റ്", sender_closure_agent: "AI ക്ലോഷർ ഏജന്റ്",
      sender_helpdesk: "SBI Eko സെൻട്രൽ ഹെൽപ്പ്ഡെസ്ക്", sender_operator: "CSP ഓപ്പറേറ്റർ"
    },
    pa: {
      ntf_sla_title: "ਤੁਹਾਡੀ ਬੇਨਤੀ ਵਿੱਚ ਉਮੀਦ ਨਾਲੋਂ ਵੱਧ ਸਮਾਂ ਲੱਗ ਰਿਹਾ ਹੈ",
      ntf_sla_msg: "{csp} ਵਿੱਚ ਤੁਹਾਡੀ ਬੇਨਤੀ {id} ਨੂੰ {m} ਮਿੰਟ ਹੋ ਗਏ ਹਨ। CSP ਓਪਰੇਟਰ ਨੂੰ ਦੱਸ ਦਿੱਤਾ ਗਿਆ ਹੈ ਅਤੇ ਇਹ ਪਹਿਲਾਂ ਸੰਭਾਲੀ ਜਾ ਰਹੀ ਹੈ। ਤੁਹਾਨੂੰ ਦੁਬਾਰਾ ਭੇਜਣ ਦੀ ਲੋੜ ਨਹੀਂ ਹੈ।",
      sender_cash_agent: "AI ਕੈਸ਼ ਏਜੰਟ", sender_avail_agent: "AI ਉਪਲਬਧਤਾ ਏਜੰਟ", sender_closure_agent: "AI ਬੰਦ ਹੋਣ ਵਾਲਾ ਏਜੰਟ",
      sender_helpdesk: "SBI Eko ਕੇਂਦਰੀ ਹੈਲਪਡੈਸਕ", sender_operator: "CSP ਓਪਰੇਟਰ"
    },
    or: {
      ntf_sla_title: "ଆପଣଙ୍କ ଅନୁରୋଧ ଆଶା କରିଥିବା ଅପେକ୍ଷା ଅଧିକ ସମୟ ନେଉଛି",
      ntf_sla_msg: "{csp}ରେ ଆପଣଙ୍କ ଅନୁରୋଧ {id} {m} ମିନିଟ ପାର ହୋଇଯାଇଛି। CSP ଅପରେଟରଙ୍କୁ ଜଣାଇ ଦିଆଯାଇଛି ଏବଂ ଏହାକୁ ପ୍ରଥମେ ଦେଖାଯାଉଛି। ଆପଣଙ୍କୁ ପୁଣି ଦାଖଲ କରିବାର ଆବଶ୍ୟକତା ନାହିଁ।",
      sender_cash_agent: "AI କ୍ୟାସ୍ ଏଜେଣ୍ଟ", sender_avail_agent: "AI ଉପଲବ୍ଧତା ଏଜେଣ୍ଟ", sender_closure_agent: "AI ବନ୍ଦ ଏଜେଣ୍ଟ",
      sender_helpdesk: "SBI Eko କେନ୍ଦ୍ରୀୟ ହେଲ୍ପଡେସ୍କ", sender_operator: "CSP ଅପରେଟର"
    }
  };
  Object.keys(NEW).forEach(function (lang) {
    window.I18N_FLOW[lang] = Object.assign(window.I18N_FLOW[lang] || {}, NEW[lang]);
  });
})();
