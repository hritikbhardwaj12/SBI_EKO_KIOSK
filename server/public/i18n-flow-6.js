// Kiosk page strings: home cards, feedback page, CSP directory and kiosk details.
// Merges per language, so it does not replace the strings in the other i18n-flow files.
(function () {
  window.I18N_FLOW = window.I18N_FLOW || {};
  var NEW = {
    en: {
      card_feedback_title: "Rate Your Service",
      card_feedback_desc: "Share feedback on the kiosk operator's service and behaviour",
      fb_page_desc: "Tell us how the operator served you. Your feedback goes to the kiosk operator and Eko management.",
      dir_all: "All Statuses", dir_open: "Open Only", dir_closed: "Closed Only",
      cash_avail: "Available", cash_limited: "Limited", btn_select: "Select",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP Operator", op_demo: "Demo Operator {n}",
      lbl_operator: "Operator", lbl_landmark: "Landmark", lbl_rate_kiosk: "Rate this kiosk",
      msg_no_wait: "No one is waiting. You can walk in now.",
      msg_held_cash: "Some withdrawals are waiting for cash. They do not hold up other customers.",
      msg_no_updates: "No updates for this kiosk right now.",
      msg_no_ratings: "No ratings yet. Be the first to rate this kiosk."
    },
    hi: {
      card_feedback_title: "सेवा की रेटिंग दें",
      card_feedback_desc: "कियोस्क ऑपरेटर की सेवा और व्यवहार पर अपनी राय दें",
      fb_page_desc: "बताइए कि ऑपरेटर ने आपकी सेवा कैसे की। आपकी राय कियोस्क ऑपरेटर और Eko प्रबंधन तक जाएगी।",
      dir_all: "सभी स्थितियाँ", dir_open: "केवल खुले", dir_closed: "केवल बंद",
      cash_avail: "उपलब्ध", cash_limited: "सीमित", btn_select: "चुनें",
      op_sbi_csp: "एसबीआई सीएसपी", op_csp_operator: "सीएसपी ऑपरेटर", op_demo: "डेमो ऑपरेटर {n}",
      lbl_operator: "ऑपरेटर", lbl_landmark: "पहचान चिह्न", lbl_rate_kiosk: "इस कियोस्क को रेट करें",
      msg_no_wait: "अभी कोई इंतज़ार में नहीं है। आप अभी आ सकते हैं।",
      msg_held_cash: "कुछ निकासी नकदी का इंतज़ार कर रही हैं। इससे अन्य ग्राहकों को देर नहीं होती।",
      msg_no_updates: "इस कियोस्क के लिए अभी कोई अपडेट नहीं है।",
      msg_no_ratings: "अभी तक कोई रेटिंग नहीं है। इस कियोस्क को सबसे पहले रेट करें।"
    },
    bn: {
      card_feedback_title: "আপনার সেবা মূল্যায়ন করুন",
      card_feedback_desc: "কিয়স্ক অপারেটরের সেবা ও আচরণ নিয়ে মতামত দিন",
      fb_page_desc: "অপারেটর আপনাকে কেমন সেবা দিয়েছেন তা আমাদের জানান। আপনার মতামত কিয়স্ক অপারেটর ও Eko কর্তৃপক্ষের কাছে যাবে।",
      dir_all: "সব অবস্থা", dir_open: "শুধু খোলা", dir_closed: "শুধু বন্ধ",
      cash_avail: "উপলব্ধ", cash_limited: "সীমিত", btn_select: "নির্বাচন করুন",
      op_sbi_csp: "এসবিআই সিএসপি", op_csp_operator: "সিএসপি অপারেটর", op_demo: "ডেমো অপারেটর {n}",
      lbl_operator: "অপারেটর", lbl_landmark: "নিকটবর্তী চিহ্ন", lbl_rate_kiosk: "এই কিয়স্ককে রেট করুন",
      msg_no_wait: "এখন কেউ অপেক্ষা করছেন না। আপনি এখনই আসতে পারেন।",
      msg_held_cash: "কিছু উত্তোলন নগদের অপেক্ষায় আছে। এতে অন্য গ্রাহকদের দেরি হয় না।",
      msg_no_updates: "এই কিয়স্কের জন্য এখন কোনো আপডেট নেই।",
      msg_no_ratings: "এখনও কোনো রেটিং নেই। এই কিয়স্ককে প্রথম রেট করুন।"
    },
    mr: {
      card_feedback_title: "तुमच्या सेवेचे मूल्यांकन करा",
      card_feedback_desc: "कियोस्क ऑपरेटरच्या सेवेबद्दल आणि वर्तनाबद्दल अभिप्राय द्या",
      fb_page_desc: "ऑपरेटरने तुम्हाला कशी सेवा दिली ते सांगा. तुमचा अभिप्राय कियोस्क ऑपरेटर आणि Eko व्यवस्थापनाकडे जाईल.",
      dir_all: "सर्व स्थिती", dir_open: "फक्त उघडे", dir_closed: "फक्त बंद",
      cash_avail: "उपलब्ध", cash_limited: "मर्यादित", btn_select: "निवडा",
      op_sbi_csp: "एसबीआय सीएसपी", op_csp_operator: "सीएसपी ऑपरेटर", op_demo: "डेमो ऑपरेटर {n}",
      lbl_operator: "ऑपरेटर", lbl_landmark: "जवळची खूण", lbl_rate_kiosk: "या कियोस्कला रेट करा",
      msg_no_wait: "सध्या कोणी थांबलेले नाही. तुम्ही आत्ता येऊ शकता.",
      msg_held_cash: "काही पैसे काढणे रोखीची वाट पाहत आहेत. त्यामुळे इतर ग्राहकांना थांबावे लागत नाही.",
      msg_no_updates: "या कियोस्कसाठी सध्या कोणतेही अपडेट नाही.",
      msg_no_ratings: "अद्याप रेटिंग नाही. या कियोस्कला पहिले रेटिंग द्या."
    },
    te: {
      card_feedback_title: "మీ సేవను రేట్ చేయండి",
      card_feedback_desc: "కియోస్క్ ఆపరేటర్ సేవ, ప్రవర్తనపై అభిప్రాయం తెలపండి",
      fb_page_desc: "ఆపరేటర్ మీకు ఎలా సేవ చేశారో మాకు తెలియజేయండి. మీ అభిప్రాయం కియోస్క్ ఆపరేటర్‌కు, Eko యాజమాన్యానికి చేరుతుంది.",
      dir_all: "అన్ని స్థితులు", dir_open: "తెరిచి ఉన్నవి మాత్రమే", dir_closed: "మూసి ఉన్నవి మాత్రమే",
      cash_avail: "అందుబాటులో ఉంది", cash_limited: "పరిమితం", btn_select: "ఎంచుకోండి",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP ఆపరేటర్", op_demo: "డెమో ఆపరేటర్ {n}",
      lbl_operator: "ఆపరేటర్", lbl_landmark: "సమీప గుర్తు", lbl_rate_kiosk: "ఈ కియోస్క్‌ను రేట్ చేయండి",
      msg_no_wait: "ఇప్పుడు ఎవరూ వేచి ఉండటం లేదు. మీరు ఇప్పుడే రావచ్చు.",
      msg_held_cash: "కొన్ని ఉపసంహరణలు నగదు కోసం వేచి ఉన్నాయి. ఇతర కస్టమర్లకు ఆలస్యం కాదు.",
      msg_no_updates: "ఈ కియోస్క్‌కు ప్రస్తుతం ఎలాంటి అప్‌డేట్‌లు లేవు.",
      msg_no_ratings: "ఇంకా రేటింగ్‌లు లేవు. ఈ కియోస్క్‌కు మొదటి రేటింగ్ ఇవ్వండి."
    },
    ta: {
      card_feedback_title: "உங்கள் சேவையை மதிப்பிடுங்கள்",
      card_feedback_desc: "கியோஸ்க் ஆபரேட்டரின் சேவை மற்றும் நடத்தை குறித்து கருத்து தெரிவிக்கவும்",
      fb_page_desc: "ஆபரேட்டர் உங்களுக்கு எவ்வாறு சேவை செய்தார் என்பதை எங்களுக்குத் தெரிவியுங்கள். உங்கள் கருத்து கியோஸ்க் ஆபரேட்டருக்கும் Eko நிர்வாகத்திற்கும் செல்லும்.",
      dir_all: "எல்லா நிலைகளும்", dir_open: "திறந்திருப்பவை மட்டும்", dir_closed: "மூடியிருப்பவை மட்டும்",
      cash_avail: "உள்ளது", cash_limited: "குறைவு", btn_select: "தேர்வு செய்",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP ஆபரேட்டர்", op_demo: "டெமோ ஆபரேட்டர் {n}",
      lbl_operator: "ஆபரேட்டர்", lbl_landmark: "அருகிலுள்ள அடையாளம்", lbl_rate_kiosk: "இந்த கியோஸ்க்கை மதிப்பிடுங்கள்",
      msg_no_wait: "இப்போது யாரும் காத்திருக்கவில்லை. நீங்கள் இப்போதே வரலாம்.",
      msg_held_cash: "சில பணம் எடுப்புகள் ரொக்கத்திற்காகக் காத்திருக்கின்றன. இது மற்ற வாடிக்கையாளர்களைத் தாமதப்படுத்தாது.",
      msg_no_updates: "இந்த கியோஸ்க்குக்கு இப்போது புதுப்பிப்புகள் இல்லை.",
      msg_no_ratings: "இன்னும் மதிப்பீடுகள் இல்லை. இந்த கியோஸ்க்கிற்கு முதல் மதிப்பீட்டை அளியுங்கள்."
    },
    gu: {
      card_feedback_title: "તમારી સેવાને રેટ કરો",
      card_feedback_desc: "કિયોસ્ક ઓપરેટરની સેવા અને વર્તન વિશે પ્રતિસાદ આપો",
      fb_page_desc: "ઓપરેટરે તમને કેવી સેવા આપી તે જણાવો. તમારો પ્રતિસાદ કિયોસ્ક ઓપરેટર અને Eko મેનેજમેન્ટ સુધી જશે.",
      dir_all: "બધી સ્થિતિ", dir_open: "ફક્ત ખુલ્લા", dir_closed: "ફક્ત બંધ",
      cash_avail: "ઉપલબ્ધ", cash_limited: "મર્યાદિત", btn_select: "પસંદ કરો",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP ઓપરેટર", op_demo: "ડેમો ઓપરેટર {n}",
      lbl_operator: "ઓપરેટર", lbl_landmark: "નજીકનું નિશાન", lbl_rate_kiosk: "આ કિયોસ્કને રેટ કરો",
      msg_no_wait: "હાલ કોઈ રાહ જોતું નથી. તમે હમણાં આવી શકો છો.",
      msg_held_cash: "કેટલીક ઉપાડ રોકડની રાહ જુએ છે. તેનાથી બીજા ગ્રાહકોને રાહ જોવી પડતી નથી.",
      msg_no_updates: "આ કિયોસ્ક માટે હાલ કોઈ અપડેટ નથી.",
      msg_no_ratings: "હજી સુધી કોઈ રેટિંગ નથી. આ કિયોસ્કને સૌથી પહેલા રેટ કરો."
    },
    kn: {
      card_feedback_title: "ನಿಮ್ಮ ಸೇವೆಯನ್ನು ರೇಟ್ ಮಾಡಿ",
      card_feedback_desc: "ಕಿಯೋಸ್ಕ್ ಆಪರೇಟರ್ ಸೇವೆ ಮತ್ತು ನಡವಳಿಕೆ ಕುರಿತು ಅಭಿಪ್ರಾಯ ತಿಳಿಸಿ",
      fb_page_desc: "ಆಪರೇಟರ್ ನಿಮಗೆ ಹೇಗೆ ಸೇವೆ ಸಲ್ಲಿಸಿದರು ಎಂದು ತಿಳಿಸಿ. ನಿಮ್ಮ ಅಭಿಪ್ರಾಯ ಕಿಯೋಸ್ಕ್ ಆಪರೇಟರ್ ಮತ್ತು Eko ಆಡಳಿತಕ್ಕೆ ತಲುಪುತ್ತದೆ.",
      dir_all: "ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು", dir_open: "ತೆರೆದಿರುವವು ಮಾತ್ರ", dir_closed: "ಮುಚ್ಚಿರುವವು ಮಾತ್ರ",
      cash_avail: "ಲಭ್ಯವಿದೆ", cash_limited: "ಸೀಮಿತ", btn_select: "ಆಯ್ಕೆ ಮಾಡಿ",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP ಆಪರೇಟರ್", op_demo: "ಡೆಮೊ ಆಪರೇಟರ್ {n}",
      lbl_operator: "ಆಪರೇಟರ್", lbl_landmark: "ಹತ್ತಿರದ ಗುರುತು", lbl_rate_kiosk: "ಈ ಕಿಯೋಸ್ಕ್ ಅನ್ನು ರೇಟ್ ಮಾಡಿ",
      msg_no_wait: "ಈಗ ಯಾರೂ ಕಾಯುತ್ತಿಲ್ಲ. ನೀವು ಈಗಲೇ ಬರಬಹುದು.",
      msg_held_cash: "ಕೆಲವು ಹಿಂಪಡೆಯುವಿಕೆಗಳು ನಗದಿಗಾಗಿ ಕಾಯುತ್ತಿವೆ. ಇದರಿಂದ ಇತರ ಗ್ರಾಹಕರಿಗೆ ವಿಳಂಬವಾಗುವುದಿಲ್ಲ.",
      msg_no_updates: "ಈ ಕಿಯೋಸ್ಕ್‌ಗೆ ಈಗ ಯಾವುದೇ ಅಪ್‌ಡೇಟ್‌ಗಳಿಲ್ಲ.",
      msg_no_ratings: "ಇನ್ನೂ ರೇಟಿಂಗ್‌ಗಳಿಲ್ಲ. ಈ ಕಿಯೋಸ್ಕ್‌ಗೆ ಮೊದಲು ರೇಟಿಂಗ್ ನೀಡಿ."
    },
    ml: {
      card_feedback_title: "നിങ്ങളുടെ സേവനം റേറ്റ് ചെയ്യുക",
      card_feedback_desc: "കിയോസ്ക് ഓപ്പറേറ്ററുടെ സേവനത്തെയും പെരുമാറ്റത്തെയും കുറിച്ച് അഭിപ്രായം പങ്കിടുക",
      fb_page_desc: "ഓപ്പറേറ്റർ നിങ്ങളെ എങ്ങനെ സേവിച്ചു എന്ന് ഞങ്ങളോട് പറയുക. നിങ്ങളുടെ അഭിപ്രായം കിയോസ്ക് ഓപ്പറേറ്റർക്കും Eko മാനേജ്മെന്റിനും ലഭിക്കും.",
      dir_all: "എല്ലാ നിലകളും", dir_open: "തുറന്നവ മാത്രം", dir_closed: "അടഞ്ഞവ മാത്രം",
      cash_avail: "ലഭ്യം", cash_limited: "പരിമിതം", btn_select: "തിരഞ്ഞെടുക്കുക",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP ഓപ്പറേറ്റർ", op_demo: "ഡെമോ ഓപ്പറേറ്റർ {n}",
      lbl_operator: "ഓപ്പറേറ്റർ", lbl_landmark: "അടുത്തുള്ള അടയാളം", lbl_rate_kiosk: "ഈ കിയോസ്കിനെ റേറ്റ് ചെയ്യുക",
      msg_no_wait: "ഇപ്പോൾ ആരും കാത്തിരിക്കുന്നില്ല. നിങ്ങൾക്ക് ഇപ്പോൾ വരാം.",
      msg_held_cash: "ചില പിൻവലിക്കലുകൾ പണത്തിനായി കാത്തിരിക്കുന്നു. ഇത് മറ്റ് ഉപഭോക്താക്കളെ തടസ്സപ്പെടുത്തുന്നില്ല.",
      msg_no_updates: "ഈ കിയോസ്കിന് ഇപ്പോൾ അപ്‌ഡേറ്റുകളൊന്നുമില്ല.",
      msg_no_ratings: "ഇതുവരെ റേറ്റിംഗുകളൊന്നുമില്ല. ഈ കിയോസ്കിന് ആദ്യം റേറ്റ് ചെയ്യൂ."
    },
    pa: {
      card_feedback_title: "ਆਪਣੀ ਸੇਵਾ ਨੂੰ ਰੇਟ ਕਰੋ",
      card_feedback_desc: "ਕਿਓਸਕ ਆਪਰੇਟਰ ਦੀ ਸੇਵਾ ਅਤੇ ਵਿਹਾਰ ਬਾਰੇ ਆਪਣੀ ਰਾਏ ਦਿਓ",
      fb_page_desc: "ਆਪਰੇਟਰ ਨੇ ਤੁਹਾਡੀ ਸੇਵਾ ਕਿਵੇਂ ਕੀਤੀ, ਇਹ ਸਾਨੂੰ ਦੱਸੋ। ਤੁਹਾਡੀ ਰਾਏ ਕਿਓਸਕ ਆਪਰੇਟਰ ਅਤੇ Eko ਪ੍ਰਬੰਧਨ ਤੱਕ ਪਹੁੰਚੇਗੀ।",
      dir_all: "ਸਾਰੀਆਂ ਸਥਿਤੀਆਂ", dir_open: "ਸਿਰਫ਼ ਖੁੱਲ੍ਹੇ", dir_closed: "ਸਿਰਫ਼ ਬੰਦ",
      cash_avail: "ਉਪਲਬਧ", cash_limited: "ਸੀਮਤ", btn_select: "ਚੁਣੋ",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP ਆਪਰੇਟਰ", op_demo: "ਡੈਮੋ ਆਪਰੇਟਰ {n}",
      lbl_operator: "ਆਪਰੇਟਰ", lbl_landmark: "ਨੇੜਲਾ ਨਿਸ਼ਾਨ", lbl_rate_kiosk: "ਇਸ ਕਿਓਸਕ ਨੂੰ ਰੇਟ ਕਰੋ",
      msg_no_wait: "ਹੁਣ ਕੋਈ ਉਡੀਕ ਨਹੀਂ ਕਰ ਰਿਹਾ। ਤੁਸੀਂ ਹੁਣੇ ਆ ਸਕਦੇ ਹੋ।",
      msg_held_cash: "ਕੁਝ ਕਢਵਾਉਣੀਆਂ ਨਕਦੀ ਦੀ ਉਡੀਕ ਕਰ ਰਹੀਆਂ ਹਨ। ਇਸ ਨਾਲ ਹੋਰ ਗਾਹਕਾਂ ਨੂੰ ਦੇਰ ਨਹੀਂ ਹੁੰਦੀ।",
      msg_no_updates: "ਇਸ ਕਿਓਸਕ ਲਈ ਹੁਣ ਕੋਈ ਅੱਪਡੇਟ ਨਹੀਂ ਹੈ।",
      msg_no_ratings: "ਅਜੇ ਤੱਕ ਕੋਈ ਰੇਟਿੰਗ ਨਹੀਂ। ਇਸ ਕਿਓਸਕ ਨੂੰ ਸਭ ਤੋਂ ਪਹਿਲਾਂ ਰੇਟ ਕਰੋ।"
    },
    or: {
      card_feedback_title: "ଆପଣଙ୍କ ସେବାକୁ ରେଟ୍ କରନ୍ତୁ",
      card_feedback_desc: "କିଓସ୍କ ଅପରେଟରଙ୍କ ସେବା ଓ ବ୍ୟବହାର ବିଷୟରେ ମତାମତ ଦିଅନ୍ତୁ",
      fb_page_desc: "ଅପରେଟର ଆପଣଙ୍କୁ କିପରି ସେବା ଦେଲେ ତାହା ଆମକୁ ଜଣାନ୍ତୁ। ଆପଣଙ୍କ ମତାମତ କିଓସ୍କ ଅପରେଟର ଏବଂ Eko ପରିଚାଳନାକୁ ଯିବ।",
      dir_all: "ସମସ୍ତ ସ୍ଥିତି", dir_open: "କେବଳ ଖୋଲା", dir_closed: "କେବଳ ବନ୍ଦ",
      cash_avail: "ଉପଲବ୍ଧ", cash_limited: "ସୀମିତ", btn_select: "ବାଛନ୍ତୁ",
      op_sbi_csp: "SBI CSP", op_csp_operator: "CSP ଅପରେଟର", op_demo: "ଡେମୋ ଅପରେଟର {n}",
      lbl_operator: "ଅପରେଟର", lbl_landmark: "ନିକଟବର୍ତ୍ତୀ ଚିହ୍ନ", lbl_rate_kiosk: "ଏହି କିଓସ୍କକୁ ରେଟ୍ କରନ୍ତୁ",
      msg_no_wait: "ବର୍ତ୍ତମାନ କେହି ଅପେକ୍ଷା କରୁନାହାଁନ୍ତି। ଆପଣ ବର୍ତ୍ତମାନ ଆସିପାରିବେ।",
      msg_held_cash: "କେତେକ ଉଠାଣ ନଗଦ ପାଇଁ ଅପେକ୍ଷାରେ ଅଛି। ଏଥିରେ ଅନ୍ୟ ଗ୍ରାହକଙ୍କୁ ବିଳମ୍ବ ହୁଏ ନାହିଁ।",
      msg_no_updates: "ଏହି କିଓସ୍କ ପାଇଁ ବର୍ତ୍ତମାନ କୌଣସି ଅପଡେଟ୍ ନାହିଁ।",
      msg_no_ratings: "ଏପର୍ଯ୍ୟନ୍ତ କୌଣସି ରେଟିଂ ନାହିଁ। ଏହି କିଓସ୍କକୁ ପ୍ରଥମେ ରେଟ୍ କରନ୍ତୁ।"
    }
  };
  var NEAR = {
    en: { card_near_title: "CSP Near Me", card_near_desc: "Tap once to fetch your location and see nearby open CSPs" },
    hi: { card_near_title: "मेरे पास CSP", card_near_desc: "एक बार टैप करें, अपना स्थान लें और नज़दीकी खुले CSP देखें" },
    bn: { card_near_title: "আমার কাছের CSP", card_near_desc: "একবার ট্যাপ করুন, আপনার অবস্থান নিন এবং কাছের খোলা CSP দেখুন" },
    mr: { card_near_title: "माझ्या जवळचे CSP", card_near_desc: "एकदा टॅप करा, तुमचे स्थान घ्या आणि जवळचे उघडे CSP पहा" },
    te: { card_near_title: "నా దగ్గర CSP", card_near_desc: "ఒక్కసారి ట్యాప్ చేయండి, మీ లొకేషన్ తీసుకుని దగ్గరలోని తెరిచి ఉన్న CSPలను చూడండి" },
    ta: { card_near_title: "என் அருகில் CSP", card_near_desc: "ஒருமுறை தட்டுங்கள், உங்கள் இருப்பிடத்தைப் பெற்று அருகிலுள்ள திறந்த CSP-களைப் பாருங்கள்" },
    gu: { card_near_title: "મારી નજીકના CSP", card_near_desc: "એકવાર ટૅપ કરો, તમારું સ્થાન મેળવો અને નજીકના ખુલ્લા CSP જુઓ" },
    kn: { card_near_title: "ನನ್ನ ಹತ್ತಿರದ CSP", card_near_desc: "ಒಮ್ಮೆ ಟ್ಯಾಪ್ ಮಾಡಿ, ನಿಮ್ಮ ಸ್ಥಳ ಪಡೆದು ಹತ್ತಿರದ ತೆರೆದ CSP ನೋಡಿ" },
    ml: { card_near_title: "എന്റെ അടുത്തുള്ള CSP", card_near_desc: "ഒരിക്കൽ ടാപ്പ് ചെയ്യുക, നിങ്ങളുടെ ലൊക്കേഷൻ എടുത്ത് അടുത്തുള്ള തുറന്ന CSP കാണുക" },
    pa: { card_near_title: "ਮੇਰੇ ਨੇੜੇ CSP", card_near_desc: "ਇੱਕ ਵਾਰ ਟੈਪ ਕਰੋ, ਆਪਣੀ ਲੋਕੇਸ਼ਨ ਲਓ ਅਤੇ ਨੇੜਲੇ ਖੁੱਲ੍ਹੇ CSP ਵੇਖੋ" },
    or: { card_near_title: "ମୋ ନିକଟରେ CSP", card_near_desc: "ଥରେ ଟ୍ୟାପ୍ କରନ୍ତୁ, ଆପଣଙ୍କ ଅବସ୍ଥାନ ନିଅନ୍ତୁ ଏବଂ ନିକଟସ୍ଥ ଖୋଲା CSP ଦେଖନ୍ତୁ" }
  };
  Object.keys(NEAR).forEach(function (lang) {
    window.I18N_FLOW[lang] = Object.assign(window.I18N_FLOW[lang] || {}, NEAR[lang]);
  });
  Object.keys(NEW).forEach(function (lang) {
    window.I18N_FLOW[lang] = Object.assign(window.I18N_FLOW[lang] || {}, NEW[lang]);
  });
})();
