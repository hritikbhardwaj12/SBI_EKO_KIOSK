/* Zero UI: voice and text assistant for the customer kiosk.
 *
 * The customer speaks or types. The server turns that into an intent (see server/zero_ui.js).
 * This script then uses the kiosk's existing screens: it opens the screen, pre-selects the
 * service and fills the form fields. It never submits. The customer checks the slip, taps
 * Review and then the existing submit button.
 *
 * Mobile-first dock (bottom of the screen, left to right):
 *   [speaker] read replies aloud on/off   [chevron] minimise the conversation
 *   [ pill ] tap to speak (voice) or type (text)
 *   [mic / keyboard] switch between voice and typing   [X] close the assistant
 *
 * Loaded after the main customer script, so it can call its functions and read its globals
 * (currentLang, picked, auth, ...). Exposed as window.zui for the inline handlers.
 */
(function () {
  'use strict';

  // Assistant strings. Hindi and English are complete; other languages use English until translated.
  const STR = {
    en: {
      title: 'Eko Assistant',
      greet: 'Welcome to Eko. How can I help you today?',
      ph_voice: 'Tap here and speak',
      ph_type: 'Type your request',
      to_text: 'Switch to typing', to_voice: 'Switch to voice',
      dock_speak_on: 'Read replies aloud: on', dock_speak_off: 'Read replies aloud: off',
      dock_min: 'Minimise', dock_close: 'Close assistant', launch: 'Open Eko Assistant',
      chip_withdraw: 'Withdraw cash', chip_deposit: 'Deposit cash', chip_find: 'Nearest kiosk',
      chip_open: 'Open now', chip_status: 'Check my status', chip_complaint: 'Register complaint',
      st_ready: 'Ready', st_listening: 'Listening…', st_thinking: 'Thinking…', st_speaking: 'Speaking…',
      mic_unsupported: 'Voice is not supported in this browser. Please type instead.',
      mic_denied: 'Microphone permission is off. Allow it in the browser, or type instead.',
      mic_nomic: 'I cannot find a microphone. Please connect one and allow microphone access, or type instead.',
      mic_insecure: 'Voice needs a secure (https) page. Please type instead.',
      no_speech: 'I did not hear anything. Tap here and try again.',
      net_err: 'The voice service is not reachable. Please type instead.',
      r_error: 'Something went wrong. Please try again.',
      r_find: 'Opening kiosks near you.',
      r_open_now: 'Here are the kiosks that are open right now.',
      r_services: 'Here are the services.',
      r_status: 'Opening your requests and their status.',
      r_complaint: 'Opening the complaint form. Choose the kiosk and tell us what happened.',
      r_support: 'Here is how to reach our helpline.',
      r_home: 'Back to the home screen.',
      r_exit: 'Okay. Tap here whenever you need me.',
      r_unknown: 'Sorry, I did not catch that. You can ask me for withdrawal, deposit, money transfer, the nearest kiosk, or your request status.',
      r_help_none: 'Please ask the kiosk operator or call the helpline for this.',
      r_pick_csp: 'First choose a kiosk near you from this list. Then I will open your {svc} form.',
      r_form_open: 'Your {svc} form is open for {csp}. Check the details, then press the button at the bottom of the form.',
      switch_ask: 'You asked for {to}, but the {from} form is open. Shall I switch to the {to} form? Anything typed in it will be cleared. Say yes or no.',
      ok_continue: 'Okay, I will keep the form as it is.',
      hist_ask: 'I found your last request: {note} Shall I fill those details here? Say yes or no.',
      hist_filled: 'Done. I have filled the details from your last request. Please check them.',
      all_set: 'All the details are filled. Please check them, then press the button at the bottom of the form. I will not press it for you.',
      field_got: 'Got it: {field} {value}.',
      field_again: 'Sorry, I did not catch the {field}. Please say it again.',
      r_deposit_hint: 'Enter the number of notes and coins on the form.',
      r_filled: 'I have filled in: {what}.',
      r_ask_amount: 'Please tell me the amount.',
      r_ask_name: 'Please tell me the account holder’s name.',
      r_need_otp: 'First verify your mobile number with the code we send you. Then ask me again.',
      r_closed: 'This kiosk is closed right now, so the form cannot open. Please choose another kiosk.',
      r_no_service: '{csp} does not offer this service.',
      fld_amount: 'amount', fld_name: 'name', fld_account: 'account number',
      svc_withdraw: 'withdrawal', svc_deposit: 'deposit', svc_transfer: 'money transfer', svc_account: 'account opening'
    },
    hi: {
      title: 'Eko सहायक',
      greet: 'Eko में आपका स्वागत है। मैं आपकी कैसे मदद कर सकता हूँ?',
      ph_voice: 'यहाँ दबाएँ और बोलें',
      ph_type: 'यहाँ अपनी बात लिखें',
      to_text: 'लिखने के लिए बदलें', to_voice: 'बोलने के लिए बदलें',
      dock_speak_on: 'जवाब बोलकर सुनाएँ: चालू', dock_speak_off: 'जवाब बोलकर सुनाएँ: बंद',
      dock_min: 'छोटा करें', dock_close: 'सहायक बंद करें', launch: 'Eko सहायक खोलें',
      chip_withdraw: 'पैसे निकालें', chip_deposit: 'पैसे जमा करें', chip_find: 'नज़दीकी केंद्र',
      chip_open: 'अभी खुले केंद्र', chip_status: 'मेरी स्थिति देखें', chip_complaint: 'शिकायत दर्ज करें',
      st_ready: 'तैयार', st_listening: 'सुन रहा हूँ…', st_thinking: 'समझ रहा हूँ…', st_speaking: 'बोल रहा हूँ…',
      mic_unsupported: 'इस ब्राउज़र में आवाज़ सपोर्ट नहीं है। कृपया लिखें।',
      mic_denied: 'माइक्रोफ़ोन की अनुमति बंद है। ब्राउज़र में अनुमति दें या लिखें।',
      mic_nomic: 'माइक्रोफ़ोन नहीं मिल रहा। कृपया माइक जोड़ें और अनुमति दें, या लिखें।',
      mic_insecure: 'आवाज़ के लिए सुरक्षित (https) पेज चाहिए। कृपया लिखें।',
      no_speech: 'कुछ सुनाई नहीं दिया। यहाँ दबाकर फिर बोलें।',
      net_err: 'आवाज़ सेवा उपलब्ध नहीं है। कृपया लिखें।',
      r_error: 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।',
      r_find: 'आपके नज़दीक के केंद्र खोल रहा हूँ।',
      r_open_now: 'अभी खुले केंद्र ये हैं।',
      r_services: 'ये सेवाएँ हैं।',
      r_status: 'आपके अनुरोध और उनकी स्थिति खोल रहा हूँ।',
      r_complaint: 'शिकायत फ़ॉर्म खोल रहा हूँ। केंद्र चुनें और बताएँ क्या हुआ।',
      r_support: 'हेल्पलाइन से संपर्क करने की जानकारी यह है।',
      r_home: 'होम स्क्रीन पर वापस।',
      r_exit: 'ठीक है। ज़रूरत हो तो यहाँ दबा लें।',
      r_unknown: 'माफ़ कीजिए, मुझे समझ नहीं आया। आप मुझसे निकासी, जमा, ट्रांसफर, नज़दीकी केंद्र या अपने अनुरोध की स्थिति के बारे में पूछ सकते हैं।',
      r_help_none: 'इसके लिए केंद्र ऑपरेटर से पूछें या हेल्पलाइन पर कॉल करें।',
      r_pick_csp: 'पहले इस सूची से अपना नज़दीकी केंद्र चुनें। फिर मैं आपका {svc} फ़ॉर्म खोल दूँगा।',
      r_form_open: '{csp} के लिए आपका {svc} फ़ॉर्म खुल गया है। विवरण जाँचें, फिर फ़ॉर्म के नीचे का बटन दबाएँ।',
      switch_ask: 'आपने {to} कहा, पर अभी {from} फ़ॉर्म खुला है। क्या मैं {to} फ़ॉर्म खोल दूँ? इसमें लिखा सब कुछ साफ़ हो जाएगा। हाँ या नहीं कहें।',
      ok_continue: 'ठीक है, फ़ॉर्म जैसा है वैसा ही रहेगा।',
      hist_ask: 'मुझे आपका पिछला अनुरोध मिला: {note} क्या मैं ये विवरण यहाँ भर दूँ? हाँ या नहीं कहें।',
      hist_filled: 'हो गया। पिछले अनुरोध से विवरण भर दिए हैं। कृपया जाँच लें।',
      all_set: 'सारे विवरण भर गए हैं। कृपया जाँचें, फिर फ़ॉर्म के नीचे का बटन दबाएँ। बटन मैं आपके लिए नहीं दबाऊँगा।',
      field_got: '{field} {value} दर्ज किया।',
      field_again: 'माफ़ कीजिए, {field} समझ नहीं आया। कृपया फिर से बताएँ।',
      r_deposit_hint: 'फ़ॉर्म में नोटों और सिक्कों की संख्या भरें।',
      r_filled: 'मैंने भर दिया है: {what}।',
      r_ask_amount: 'कृपया राशि बताएँ।',
      r_ask_name: 'कृपया खाताधारक का नाम बताएँ।',
      r_need_otp: 'पहले भेजे गए कोड से अपना मोबाइल नंबर सत्यापित करें। फिर मुझसे दोबारा कहें।',
      r_closed: 'यह केंद्र अभी बंद है, इसलिए फ़ॉर्म नहीं खुल सकता। कोई और केंद्र चुनें।',
      r_no_service: '{csp} यह सेवा नहीं देता।',
      fld_amount: 'राशि', fld_name: 'नाम', fld_account: 'खाता नंबर',
      svc_withdraw: 'निकासी', svc_deposit: 'जमा', svc_transfer: 'ट्रांसफर', svc_account: 'खाता खोलना'
    }
  };

  // Speech language per UI language. Browsers support these to varying degrees; the typed
  // route always works when speech is unavailable.
  const BCP47 = {
    en: 'en-IN', hi: 'hi-IN', bn: 'bn-IN', mr: 'mr-IN', te: 'te-IN', ta: 'ta-IN',
    gu: 'gu-IN', kn: 'kn-IN', ml: 'ml-IN', pa: 'pa-IN', or: 'or-IN'
  };
  const CHIPS = [
    ['chip_withdraw', 'withdraw cash'], ['chip_deposit', 'deposit cash'], ['chip_find', 'find the nearest kiosk'],
    ['chip_open', 'show kiosks open now'], ['chip_status', 'check my status'], ['chip_complaint', 'I want to register a complaint']
  ];
  const SVC_RE = {
    WITHDRAW: /^cash withdrawal/i, DEPOSIT: /^cash deposit/i,
    TRANSFER: /^money transfer/i, OPEN_ACCOUNT: /^new account opening/i
  };
  const SVC_KEY = { WITHDRAW: 'svc_withdraw', DEPOSIT: 'svc_deposit', TRANSFER: 'svc_transfer', OPEN_ACCOUNT: 'svc_account' };

  // Icons: 24-unit grid, stroke only, so they take the button's colour.
  const svg = inner => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  const ICON = {
    speaker: svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>'),
    muted: svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>'),
    minimise: svg('<path d="m6 9 6 6 6-6"/>'),
    mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
    keyboard: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>')
  };

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const TTS = ('speechSynthesis' in window) && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;

  let state = 'idle';            // idle | listening | thinking | speaking
  let mode = SR ? 'voice' : 'text';   // voice | text: what the dock's right-hand button switches to
  let speakOn = true;
  let session = null;            // the current listening session (see beginSession)
  let listenOn = false;          // the customer wants the assistant listening until they stop it
  let netRetries = 0;            // network failures retried in a row before the customer is told
  let interim = '';              // what the customer is saying right now, shown in the pill
  let speakGen = 0;              // bumps on every speech start or stop, so stale callbacks do nothing
  let greeted = false;           // the welcome is said once per page visit
  let closedByUser = false;      // the customer pressed X: the assistant stays off until they reopen it
  let pending = null;            // a form the customer asked for before choosing a kiosk
  let pendingAsk = null;         // a yes/no question the assistant asked: { yes(), no() }
  let followUp = null;           // runs after the current reply is spoken (e.g. offer the last request)
  let lastReply = '';
  let els = {};

  function zt(key, vars) {
    const t = STR[currentLang] || {};
    let s = t[key] != null ? t[key] : (STR.en[key] != null ? STR.en[key] : key);
    if (vars) Object.keys(vars).forEach(k => { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }

  function panelOpen() { return !!els.panel && els.panel.classList.contains('open'); }

  // ---------- DOM ----------
  function build() {
    const chips = CHIPS.map(([k, phrase]) =>
      `<button type="button" class="zui-chip" data-zt="${k}" data-phrase="${phrase}" onclick="zui.chip(this)"></button>`).join('');

    const dock = document.createElement('div');
    dock.className = 'zui-dock';
    dock.id = 'zuiDock';
    dock.setAttribute('role', 'toolbar');
    dock.hidden = false;
    dock.dataset.state = 'idle';
    dock.innerHTML = `
      <button type="button" class="zui-round" id="zuiSpeakBtn" aria-pressed="true" onclick="zui.speakToggle()"></button>
      <button type="button" class="zui-round" id="zuiMinBtn" onclick="zui.minimise()"></button>
      <div class="zui-pill" id="zuiPill">
        <button type="button" class="zui-pill-face" id="zuiPillFace" onclick="zui.pillTap()">
          <span class="zui-pill-text" id="zuiPillText"></span>
        </button>
        <form class="zui-pill-form zui-hidden" id="zuiText" onsubmit="zui.sendText(event)">
          <input class="zui-input" id="zuiInput" type="text" autocomplete="off" enterkeyhint="send" />
        </form>
      </div>
      <button type="button" class="zui-round zui-main" id="zuiModeBtn" onclick="zui.toggleMode()"></button>
      <button type="button" class="zui-round" id="zuiCloseBtn" onclick="zui.close()"></button>`;
    document.body.appendChild(dock);

    const panel = document.createElement('section');
    panel.className = 'zui-panel';
    panel.id = 'zuiPanel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'zuiTitle');
    panel.dataset.state = 'idle';
    panel.innerHTML = `
      <div class="zui-head">
        <h2 id="zuiTitle" data-zt="title"></h2>
        <span class="zui-status" aria-live="polite"><span class="zui-dot" aria-hidden="true"></span><span id="zuiStatus"></span></span>
      </div>
      <div class="zui-log" id="zuiLog" role="log" aria-live="polite"></div>
      <div class="zui-chips" id="zuiChips">${chips}</div>`;
    document.body.appendChild(panel);

    const launch = document.createElement('button');
    launch.type = 'button';
    launch.className = 'zui-launch';
    launch.id = 'zuiLaunch';
    launch.hidden = true;
    launch.innerHTML = ICON.mic;
    launch.onclick = () => zui.reopen();
    document.body.appendChild(launch);

    els = {
      dock, panel, launch,
      speakBtn: document.getElementById('zuiSpeakBtn'),
      minBtn: document.getElementById('zuiMinBtn'),
      pillFace: document.getElementById('zuiPillFace'),
      pillText: document.getElementById('zuiPillText'),
      text: document.getElementById('zuiText'),
      input: document.getElementById('zuiInput'),
      modeBtn: document.getElementById('zuiModeBtn'),
      closeBtn: document.getElementById('zuiCloseBtn'),
      log: document.getElementById('zuiLog'),
      status: document.getElementById('zuiStatus')
    };
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') zui.minimise(); });
    zuiApplyLabels();
    setMode(mode);
    updatePill();
  }

  function zuiApplyLabels() {
    if (!els.dock) return;
    document.querySelectorAll('#zuiPanel [data-zt]').forEach(el => { el.textContent = zt(el.dataset.zt); });
    els.input.placeholder = zt('ph_type');
    els.input.setAttribute('aria-label', zt('ph_type'));
    els.minBtn.innerHTML = ICON.minimise;
    els.minBtn.setAttribute('aria-label', zt('dock_min'));
    els.closeBtn.innerHTML = ICON.close;
    els.closeBtn.setAttribute('aria-label', zt('dock_close'));
    els.launch.setAttribute('aria-label', zt('launch'));
    els.launch.title = zt('launch');
    updateSpeakBtn();
    setMode(mode);
    setState(state);
  }

  function updateSpeakBtn() {
    if (!els.speakBtn) return;
    els.speakBtn.innerHTML = speakOn ? ICON.speaker : ICON.muted;
    els.speakBtn.setAttribute('aria-pressed', speakOn ? 'true' : 'false');
    els.speakBtn.setAttribute('aria-label', zt(speakOn ? 'dock_speak_on' : 'dock_speak_off'));
    els.speakBtn.title = zt(speakOn ? 'dock_speak_on' : 'dock_speak_off');
  }

  function setState(s) {
    state = s;
    if (!els.dock) return;
    els.dock.dataset.state = s;
    els.panel.dataset.state = s;
    els.status.textContent = zt({ idle: 'st_ready', listening: 'st_listening', thinking: 'st_thinking', speaking: 'st_speaking' }[s]);
    if (els.launch) els.launch.classList.toggle('is-live', s === 'listening');
    updatePill();
  }

  // The pill shows what the assistant is doing, or the last reply while the panel is minimised.
  function updatePill() {
    if (!els.pillText) return;
    let t;
    if (state === 'listening') t = interim || zt('st_listening');
    else if (state === 'thinking') t = zt('st_thinking');
    else if (state === 'speaking') t = zt('st_speaking');
    else t = (!panelOpen() && lastReply) ? lastReply : zt('ph_voice');
    els.pillText.textContent = t;
    els.pillFace.classList.toggle('is-live', state === 'listening');
  }

  // Voice mode: the pill is tappable and the assistant listens. Text mode: the pill is a text field.
  function setMode(m) {
    if (m === 'voice' && !SR) m = 'text';
    mode = m;
    if (!els.dock) return;
    const voice = m === 'voice';
    els.pillFace.classList.toggle('zui-hidden', !voice);
    els.text.classList.toggle('zui-hidden', voice);
    els.modeBtn.innerHTML = voice ? ICON.mic : ICON.keyboard;
    els.modeBtn.setAttribute('aria-label', zt(voice ? 'to_text' : 'to_voice'));
    els.modeBtn.title = zt(voice ? 'to_text' : 'to_voice');
    els.modeBtn.disabled = !SR;
    if (!voice) els.input.focus();
  }

  function addMsg(text, who) {
    const div = document.createElement('div');
    div.className = 'zui-msg ' + who;
    div.textContent = text;
    els.log.appendChild(div);
    while (els.log.children.length > 24) els.log.removeChild(els.log.firstChild);
    els.log.scrollTop = els.log.scrollHeight;
  }
  function addMe(text) { addMsg(text, 'me'); }
  function addBot(text) {
    addMsg(text, 'bot');
    lastReply = text;
    updatePill();
  }

  // ---------- open / minimise / close ----------
  // Shows the conversation. The first time, the assistant welcomes the customer and then listens.
  function openPanel() {
    els.panel.classList.add('open');
    els.log.scrollTop = els.log.scrollHeight;
    syncLayout();
    updatePill();
    if (!greeted) {
      greeted = true;
      addBot(zt('greet'));
      speak(zt('greet'), listenIfVoice);
    } else {
      listenIfVoice();
    }
  }
  // Starts listening when the conversation is open in voice mode (after the welcome and after each reply).
  function listenIfVoice() {
    // Keeps listening while minimised too; only X (closedByUser) turns it off.
    if (!closedByUser && mode === 'voice' && SR) { listenOn = true; beginSession(); }
  }
  // Side column on laptops, bottom sheet on phones. The page gets room for the column only while it is open.
  function syncLayout() {
    document.body.classList.toggle('zui-side-open', !!els.dock && !els.dock.hidden && panelOpen());
  }
  // Adds a message from the assistant on its own (not as an answer), then speaks it.
  function say(text) {
    addBot(text);
    speak(text, listenIfVoice);
  }
  // Hides the conversation. The dock stays so the customer can speak again.
  // Minimise: the conversation hides and only the small launcher stays on screen. Listening carries on,
  // so the customer does not have to restart the mic. The launcher turns red while the mic is listening.
  function collapse() {
    if (!els.panel) return;
    els.panel.classList.remove('open');
    els.dock.hidden = true;
    els.launch.hidden = false;
    syncLayout();
    updatePill();
  }

  // ---------- speech in ----------
  // Each listening session has its own handlers, so a session that ends late cannot change the current one.
  // The assistant keeps listening (restarting after silence) until the customer stops it, taps the pill,
  // switches to typing, minimises or closes.
  function stopListening() {
    listenOn = false;
    endSession();
  }
  function endSession() {
    const s = session;
    session = null;
    interim = '';
    try { if (s) s.abort(); } catch (e) { /* already stopped */ }
  }
  function pillTap() {
    if (!panelOpen()) return openPanel();
    if (listenOn) return stopListening();
    stopSpeaking();
    listenOn = true;
    beginSession();
  }
  function beginSession() {
    if (!listenOn) return;
    if (!SR) { listenOn = false; return addBot(zt('mic_unsupported')); }
    if (!window.isSecureContext) { listenOn = false; return addBot(zt('mic_insecure')); }
    if (state === 'thinking' || state === 'speaking') return;   // resumes once the reply has been spoken
    endSession();
    const s = new SR();
    session = s;
    s.lang = BCP47[currentLang] || 'en-IN';
    s.interimResults = true;
    s.continuous = true;           // keep listening through short pauses instead of stopping after each one
    s.maxAlternatives = 1;
    s.onstart = () => { if (session === s) { netRetries = 0; setState('listening'); } };
    s.onresult = e => {
      if (session !== s) return;
      netRetries = 0;
      let finalText = '', partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else partial += e.results[i][0].transcript;
      }
      if (finalText.trim()) {
        endSession();
        ask(finalText.trim(), 'voice');
        return;
      }
      interim = partial.trim();
      updatePill();
    };
    s.onend = () => {
      if (session !== s) return;
      session = null;
      interim = '';
      // While the customer still wants listening, keep the listening look during the quick restart (no flicker)
      if (listenOn) setTimeout(beginSession, 150);
      else if (state === 'listening') setState('idle');
    };
    s.onerror = e => {
      if (session !== s) return;
      // Silence is not an error: the session ends and onend restarts it
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      console.warn('[Zero UI] speech error:', e.error, e.message || '');
      // Browsers can report a short network hiccup when a session starts. Retry before telling the customer.
      if (e.error === 'network' && netRetries < 3) {
        netRetries++;
        endSession();
        setState('idle');
        setTimeout(() => { if (listenOn && !session) beginSession(); }, 1000 * netRetries);
        return;
      }
      listenOn = false;
      endSession();
      setState('idle');
      const key = (e.error === 'not-allowed' || e.error === 'service-not-allowed') ? 'mic_denied'
        : e.error === 'audio-capture' ? 'mic_nomic' : 'net_err';
      // The browser's error code is shown too, so a problem can be traced to its cause
      addBot(zt(key) + ' (' + e.error + ')');
    };
    try { s.start(); }
    catch (e) { session = null; listenOn = false; setState('idle'); addBot(zt('mic_unsupported')); }
  }

  // ---------- speech out ----------
  // done() runs only when this utterance finishes on its own, not when it is cut off.
  function speak(text, done) {
    if (!speakOn || !TTS || !text) { if (done) done(); return; }
    const gen = ++speakGen;
    TTS.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const lang = BCP47[currentLang] || 'en-IN';
    u.lang = lang;
    u.rate = 0.95;
    const voices = TTS.getVoices ? TTS.getVoices() : [];
    const v = voices.find(x => x.lang === lang) || voices.find(x => x.lang.split('-')[0] === currentLang);
    if (v) u.voice = v;
    u.onstart = () => { if (gen === speakGen) setState('speaking'); };
    let finished = false;
    let watchdog = null;
    const finish = () => {
      if (finished || gen !== speakGen) return;
      finished = true;
      clearTimeout(watchdog);
      if (state === 'speaking') setState('idle');
      if (done) done();
    };
    u.onend = finish;
    u.onerror = finish;
    // Some browsers never fire onend for a voice. Carry on after a generous estimate so listening cannot stall.
    watchdog = setTimeout(finish, 4000 + text.length * 90);
    TTS.speak(u);
  }
  function stopSpeaking() {
    speakGen++;
    if (TTS) TTS.cancel();
    if (state === 'speaking') setState('idle');
  }

  // ---------- request handling ----------
  async function ask(text, source) {
    text = String(text || '').trim();
    if (!text) return;
    if (!els.panel) build();
    addMe(text);
    setState('thinking');
    // A request that hangs must not leave the assistant stuck on 'thinking' (it would stop listening and answering)
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    let res;
    try {
      res = await fetch(API + '/api/zero-ui/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, lang: currentLang }),
        signal: ctrl.signal
      });
    } catch (e) {
      clearTimeout(timer);
      setState('idle');
      return addBot(zt('net_err'));
    }
    clearTimeout(timer);
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      setState('idle');
      return addBot(zt('r_error'));
    }
    let reply;
    try {
      reply = respond(out, text);
    } catch (e) {
      // Never leave the customer without an answer: say so and carry on listening
      console.error('[Zero UI] could not answer:', e);
      reply = zt('r_error');
    }
    setState('idle');
    addBot(reply);
    const next = followUp;
    followUp = null;
    // After the reply is spoken, offer anything pending (such as the last request), else keep listening.
    speak(reply, async () => {
      if (next) await next();
      else listenIfVoice();
    });
  }

  // ---------- form context: the assistant stays with the customer while a slip is open ----------
  const YES_RE = /^(yes\b|yeah\b|yep\b|ya\b|ok\b|okay\b|sure\b|correct\b|right\b|please\b|go ahead|do it|kar do|karo|haan|han\b|ha\b|ji\b|theek|thik|हाँ|हां|हा(?![ऀ-ॿ])|जी|ठीक|अच्छा|कर दो|करो)/i;
  const NO_RE = /^(no\b|nope\b|nahi|nahin|नहीं|नही)/i;
  const FIELDS = {
    withdrawScreen: [['wAmount', 'amount'], ['wName', 'name']],
    transferScreen: [['tAmount', 'amount'], ['tName', 'name']],
    depositScreen: [['dName', 'name']],
    openaccScreen: [['oName', 'name']]
  };

  // The intent of the slip that is open right now, or null
  function openFormIntent() {
    if (!document.getElementById('action-modal').classList.contains('show')) return null;
    return Object.keys(FORM_SCREEN).find(k => isActiveScreen(FORM_SCREEN[k])) || null;
  }
  function missingFields(screen) {
    return (FIELDS[screen] || []).filter(([id]) => !fvalue(id));
  }
  function promptFor(kind) {
    return zt(kind === 'amount' ? 'r_ask_amount' : 'r_ask_name');
  }

  // Opens a form and, if it still has empty fields, offers the customer's last request of that type.
  function startFormTurn(intent, s) {
    const reply = startForm(intent, s);
    const screen = FORM_SCREEN[intent];
    if (openFormIntent() === intent && missingFields(screen).length) {
      followUp = () => offerHistory(screen);
    }
    return reply;
  }

  // Decides the reply while a slip may already be open. It never submits anything.
  function respond(out, text) {
    const intent = out.intent;
    const s = out.slots || {};
    followUp = null;

    // An answer to the yes/no question asked last
    if (pendingAsk) {
      const q = pendingAsk;
      pendingAsk = null;
      const t = String(text || '').trim();
      if (NO_RE.test(t)) return q.no();
      if (YES_RE.test(t)) return q.yes();
    }

    const open = openFormIntent();
    if (!open) return perform(out);

    // Speaks a different service while another slip is open: ask first, never switch silently
    if (FORM_SCREEN[intent] && intent !== open) {
      const from = zt(SVC_KEY[open]);
      const to = zt(SVC_KEY[intent]);
      pendingAsk = {
        yes: () => startFormTurn(intent, s),
        no: () => zt('ok_continue')
      };
      return zt('switch_ask', { from, to });
    }
    // Same service: fill what was said into the open slip
    if (intent === open) return fillForm(open, s, zt(SVC_KEY[open]));
    // Plain words while a slip is open: the answer to the next empty field
    // answerField works on the screen id (for example depositScreen), not the intent (DEPOSIT)
    if (intent === 'UNKNOWN') return answerField(FORM_SCREEN[open], s, text);
    return perform(out);
  }

  // Treats the customer's words as the answer to the first empty field of the open slip.
  function answerField(screen, s, text) {
    // A deposit needs its amount first: a plain number is the amount, not the name
    if (screen === 'depositScreen' && !depositHasAmount()) {
      const digits = String(s.amount || String(text || '').replace(/\D/g, ''));
      if (digits && digits.length <= 9 && Number(digits) > 0) {
        return fillForm('DEPOSIT', { amount: Number(digits), name: s.name }, zt(SVC_KEY.DEPOSIT));
      }
      return zt('field_again', { field: zt('fld_amount') });
    }
    const missing = missingFields(screen);
    if (!missing.length) return zt('all_set');
    const [id, kind] = missing[0];
    let val = null;
    if (kind === 'amount') {
      if (s.amount) val = String(s.amount);
      else {
        const digits = String(text || '').replace(/\D/g, '');
        if (digits && digits.length <= 9) val = digits;
      }
    } else if (s.name) {
      val = s.name;
    } else {
      const t = String(text || '').trim().replace(/[.!?।]+$/, '');
      if (/^[\p{L}\s.'-]+$/u.test(t) && t.split(/\s+/).length <= 4) val = t;
    }
    if (!val) return zt('field_again', { field: zt('fld_' + kind) });
    setField(id, val);
    if (id === 'wAmount') wdWords();
    if (id === 'tAmount') trWords();
    faSchedule(screen);
    revealNext(screen);
    const got = zt('field_got', { field: zt('fld_' + kind), value: val });
    const rest = missingFields(screen);
    return rest.length ? got + ' ' + promptFor(rest[0][1]) : got + ' ' + zt('all_set');
  }

  // Asks whether to use the customer's own last request of this type. Only their own record is used.
  async function offerHistory(screen) {
    if (!auth || !auth.token) return;
    const cfg = FA_FORMS[screen];
    let data;
    try {
      const res = await fetch(API + '/api/form-assist/autofill?serviceType=' + encodeURIComponent(cfg.serviceType()), {
        headers: { 'Authorization': 'Bearer ' + auth.token }
      });
      data = await res.json();
    } catch (e) { return; }
    if (!data || !data.found || openFormIntent() !== Object.keys(FORM_SCREEN).find(k => FORM_SCREEN[k] === screen)) return;
    pendingAsk = {
      yes: () => applyHistory(screen, data),
      no: () => zt('ok_continue')
    };
    say(zt('hist_ask', { note: data.note || '' }));
  }

  // Fills only the empty fields from the customer's last request. The customer still reviews and submits.
  function applyHistory(screen, data) {
    const cfg = FA_FORMS[screen];
    let filled = 0;
    for (const [inputId, key] of Object.entries(cfg.fill)) {
      const el = document.getElementById(inputId);
      const val = data.fields[key];
      if (el && val && !String(el.value || '').trim()) { el.value = val; filled++; }
    }
    if (filled) faSchedule(screen);
    const rest = missingFields(screen);
    return zt(filled ? 'hist_filled' : 'all_set') + (rest.length ? ' ' + promptFor(rest[0][1]) : '');
  }

  // Runs the screen the intent names. Returns the text to show and speak.
  // Screen-changing intents collapse the panel so the kiosk page is visible.
  function perform(out) {
    const intent = out.intent;
    const s = out.slots || {};
    // Changing screen does not close the conversation: the customer minimises or closes it.
    const act = fn => fn();
    switch (intent) {
      // Forms do not close the conversation: the assistant stays open above the slip.
      case 'WITHDRAW': case 'DEPOSIT': case 'TRANSFER': case 'OPEN_ACCOUNT':
        return startFormTurn(intent, s);
      case 'OPEN_NOW':
        return act(() => {
          const sel = document.getElementById('dirStatusSelect');
          if (sel) sel.value = 'OPEN';
          openDirectory();
          return zt('r_open_now');
        });
      case 'FIND_CSP':
        return act(() => { openFindCsp(); return zt('r_find'); });
      case 'SERVICES':
        return act(() => { openServices(); return zt('r_services'); });
      case 'CHECK_STATUS':
        return act(() => { openHistory(); return zt('r_status'); });
      case 'COMPLAINT':
        return act(() => { openFeedback(); return zt('r_complaint'); });
      case 'SUPPORT':
        return act(() => { goScreen('support'); return zt('r_support'); });
      case 'GO_HOME':
        return act(() => { goScreen('home'); return zt('r_home'); });
      case 'EXIT':
        return act(() => zt('r_exit'));
      case 'HELP_QUESTION':
        return out.answer || zt('r_help_none');
      default:
        return zt('r_unknown');
    }
  }

  // Opens the service form for the chosen kiosk and fills what the customer already said.
  function startForm(intent, s) {
    const label = zt(SVC_KEY[intent]);
    if (!picked) {
      pending = { intent, slots: s };
      if (window.innerWidth < 1200) collapse();   // the kiosk list must not sit under the sheet
      openFindCsp();
      return zt('r_pick_csp', { svc: label });
    }
    if (isCspClosed(picked)) return zt('r_closed');
    const list = cspServices(picked);
    const j = list.findIndex(x => SVC_RE[intent].test(x));
    if (j < 0) return zt('r_no_service', { csp: picked.name });

    selectCsp(picked.id);          // opens the service list for this kiosk
    modalPickSvc(j, list[j]);      // chooses the service
    nextFromService();             // opens the form (or the OTP screen if not verified)
    if (!auth) return zt('r_need_otp');
    if (!document.getElementById(FORM_SCREEN[intent]).classList.contains('active')) return zt('r_need_otp');
    return fillForm(intent, s, label);
  }
  const FORM_SCREEN = { WITHDRAW: 'withdrawScreen', DEPOSIT: 'depositScreen', TRANSFER: 'transferScreen', OPEN_ACCOUNT: 'openaccScreen' };

  // On phones the conversation sheet covers the lower part of a slip, so scroll the field being filled above it.
  function revealField(id) {
    if (window.innerWidth >= 1200 || !panelOpen()) return;
    const el = document.getElementById(id);
    const box = el && el.closest('.modal-box');
    if (!box) return;
    const limit = els.panel.getBoundingClientRect().top - 12;
    const r = el.getBoundingClientRect();
    if (r.bottom > limit) box.scrollTop += r.bottom - limit + 16;
  }
  // Reveals the next empty field of the open slip, or the last one if all are filled.
  function revealNext(screen) {
    const next = missingFields(screen)[0] || (FIELDS[screen] || []).slice(-1)[0];
    if (next) revealField(next[0]);
  }

  function setField(id, value) {
    const el = document.getElementById(id);
    if (!el || !value) return false;
    el.value = value;
    return true;
  }

  // Deposit: the amount is split into the largest notes first, the rest goes to coins. The customer checks it
  // and presses the button themselves.
  function depositHasAmount() {
    return typeof window.calcDep === 'function' && window.calcDep() > 0;
  }
  function fillDenoms(amount) {
    const inputs = [...document.querySelectorAll('#noteRows input')];
    if (!inputs.length) return false;
    inputs.forEach(i => { i.value = ''; });
    let left = Math.floor(Number(amount) || 0);
    const byValue = [...inputs].sort((a, b) => Number(b.dataset.d) - Number(a.dataset.d));
    byValue.forEach(i => {
      const d = Number(i.dataset.d);
      const n = Math.floor(left / d);
      if (n > 0) { i.value = n; left -= n * d; }
    });
    const coins = document.getElementById('coins');
    if (coins) coins.value = left > 0 ? left : '';
    if (typeof window.calcDep === 'function') window.calcDep();
    return true;
  }

  function fillForm(intent, s, label) {
    const filled = [];
    const missing = [];
    if (intent === 'WITHDRAW') {
      if (setField('wAmount', s.amount)) { wdWords(); faSchedule('withdrawScreen'); filled.push(zt('fld_amount')); }
      if (setField('wName', s.name)) { faSchedule('withdrawScreen'); filled.push(zt('fld_name')); }
      if (setField('wAcc', s.accountNo)) { faSchedule('withdrawScreen'); filled.push(zt('fld_account')); }
      if (!s.amount) missing.push(zt('r_ask_amount'));
      if (!s.name) missing.push(zt('r_ask_name'));
    } else if (intent === 'TRANSFER') {
      if (setField('tAmount', s.amount)) { trWords(); faSchedule('transferScreen'); filled.push(zt('fld_amount')); }
      if (setField('tName', s.name)) { faSchedule('transferScreen'); filled.push(zt('fld_name')); }
      if (!s.amount) missing.push(zt('r_ask_amount'));
      if (!s.name) missing.push(zt('r_ask_name'));
    } else if (intent === 'DEPOSIT') {
      if (s.amount && fillDenoms(s.amount)) filled.push(zt('fld_amount'));
      if (setField('dName', s.name)) { faSchedule('depositScreen'); filled.push(zt('fld_name')); }
      if (!s.amount && !depositHasAmount()) missing.push(zt('r_ask_amount'));
      if (!s.name) missing.push(zt('r_ask_name'));
    } else if (intent === 'OPEN_ACCOUNT') {
      if (setField('oName', s.name)) filled.push(zt('fld_name'));
      if (!s.name) missing.push(zt('r_ask_name'));
    }
    const parts = [zt('r_form_open', { svc: label, csp: picked.name })];
    if (intent === 'DEPOSIT') parts.push(zt('r_deposit_hint'));
    if (filled.length) parts.push(zt('r_filled', { what: filled.join(', ') }));
    parts.push(...missing);
    revealNext(FORM_SCREEN[intent]);
    return parts.join(' ');
  }

  // A form asked for before a kiosk was chosen continues once the customer taps a kiosk.
  const baseSelectCsp = window.selectCsp;
  window.selectCsp = function (id) {
    baseSelectCsp(id);
    if (pending && picked && picked.id === id) {
      const p = pending;
      pending = null;
      const reply = startFormTurn(p.intent, p.slots);
      if (els.panel) addBot(reply);
      if (els.panel && !panelOpen() && !closedByUser && window.innerWidth < 1200) openPanel();
      const next = followUp;
      followUp = null;
      speak(reply, async () => { if (next) await next(); });
    }
  };

  // ---------- public API for the inline handlers ----------
  window.zui = {
    // Shows the dock's conversation (first open welcomes the customer and listens).
    open: openPanel,
    collapse,
    minimise: collapse,
    pillTap,
    toggleMode() {
      const toText = mode === 'voice';
      if (toText) stopListening();
      setMode(toText ? 'text' : 'voice');
    },
    // Closes the assistant entirely: only the small launcher remains.
    close() {
      closedByUser = true;
      stopListening();
      stopSpeaking();
      collapse();
    },
    reopen() {
      closedByUser = false;
      els.dock.hidden = false;
      els.launch.hidden = true;
      openPanel();
    },
    stop() { stopListening(); stopSpeaking(); },
    speakToggle() {
      speakOn = !speakOn;
      if (!speakOn) stopSpeaking();
      updateSpeakBtn();
    },
    chip(btn) { ask(btn.dataset.phrase, 'chip'); },
    sendText(e) {
      e.preventDefault();
      const v = els.input.value;
      els.input.value = '';
      ask(v, 'text');
    }
  };

  // Keep the assistant's labels in the language the customer picked
  const baseChange = window.changeLanguage;
  window.changeLanguage = function (langKey) {
    baseChange(langKey);
    zuiApplyLabels();
  };

  // Build on load. The dock is visible at once; the conversation opens when the customer taps it.
  build();
})();
