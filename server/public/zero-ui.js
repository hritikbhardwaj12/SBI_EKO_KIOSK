/* Zero UI: voice and text assistant for the customer kiosk.
 *
 * The customer speaks or types. The server turns that into an intent (see server/zero_ui.js).
 * This script then uses the kiosk's existing screens: it opens the screen, pre-selects the
 * service and fills the form fields. It never submits. The customer checks the slip, taps
 * Review and then the existing submit button.
 *
 * Loaded after the main customer script, so it can call its functions and read its globals
 * (currentLang, picked, auth, ...). Exposed as window.zui for the inline handlers.
 */
(function () {
  'use strict';

  // Assistant strings. Hindi and English are complete; other languages use English until translated.
  const STR = {
    en: {
      bar_title: 'Tell Eko what you need',
      title: 'Eko Assistant',
      sub: 'Speak or type. I will open the right screen for you.',
      tab_voice: '🎤 Speak', tab_text: '⌨️ Type',
      hint_voice: 'Tap the mic and say what you need, for example “withdraw 2000”.',
      mic_label: 'Start speaking',
      type_ph: 'Type here, for example: withdraw 2000',
      send: 'Send', stop: 'Stop', exit: 'Back to website',
      read_aloud: 'Read replies aloud',
      st_ready: 'Ready', st_listening: 'Listening…', st_thinking: 'Thinking…', st_speaking: 'Speaking…',
      chip_withdraw: 'Withdraw cash', chip_deposit: 'Deposit cash', chip_find: 'Nearest kiosk',
      chip_open: 'Open now', chip_status: 'Check my status', chip_complaint: 'Register complaint',
      greet: 'Hello! What would you like to do? You can say: withdraw 2000, find the nearest kiosk, or check my status.',
      mic_unsupported: 'Voice is not supported in this browser. Please type instead.',
      mic_denied: 'Microphone permission is off. Allow it in the browser, or type instead.',
      no_speech: 'I did not hear anything. Tap the mic and try again.',
      net_err: 'The voice service is not reachable. Please type instead.',
      r_error: 'Something went wrong. Please try again.',
      r_find: 'Opening kiosks near you.',
      r_open_now: 'Here are the kiosks that are open right now.',
      r_services: 'Here are the services.',
      r_status: 'Opening your requests and their status.',
      r_complaint: 'Opening the complaint form. Choose the kiosk and tell us what happened.',
      r_support: 'Here is how to reach our helpline.',
      r_home: 'Back to the home screen.',
      r_exit: 'Okay. Tap the microphone whenever you need me.',
      r_unknown: 'I did not understand that. Try “withdraw 2000”, “find the nearest kiosk”, or “check my status”.',
      r_help_none: 'Please ask the kiosk operator or call the helpline for this.',
      r_pick_csp: 'First choose a kiosk near you from this list. Then I will open your {svc} form.',
      r_form_open: 'Your {svc} form is open for {csp}. Check the details, then tap Review.',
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
      bar_title: 'Eko को बताएं, क्या चाहिए',
      title: 'Eko सहायक',
      sub: 'बोलें या लिखें। मैं सही स्क्रीन खोल दूँगा।',
      tab_voice: '🎤 बोलें', tab_text: '⌨️ लिखें',
      hint_voice: 'माइक दबाएँ और बोलें, जैसे “2000 निकालने हैं”।',
      mic_label: 'बोलना शुरू करें',
      type_ph: 'यहाँ लिखें, जैसे: 2000 निकालने हैं',
      send: 'भेजें', stop: 'रोकें', exit: 'वेबसाइट पर वापस',
      read_aloud: 'जवाब बोलकर सुनाएँ',
      st_ready: 'तैयार', st_listening: 'सुन रहा हूँ…', st_thinking: 'समझ रहा हूँ…', st_speaking: 'बोल रहा हूँ…',
      chip_withdraw: 'पैसे निकालें', chip_deposit: 'पैसे जमा करें', chip_find: 'नज़दीकी केंद्र',
      chip_open: 'अभी खुले केंद्र', chip_status: 'मेरी स्थिति देखें', chip_complaint: 'शिकायत दर्ज करें',
      greet: 'नमस्ते! आप क्या करना चाहते हैं? आप कह सकते हैं: 2000 निकालने हैं, नज़दीकी केंद्र खोजें, या मेरी स्थिति देखें।',
      mic_unsupported: 'इस ब्राउज़र में आवाज़ सपोर्ट नहीं है। कृपया लिखें।',
      mic_denied: 'माइक्रोफ़ोन की अनुमति बंद है। ब्राउज़र में अनुमति दें या लिखें।',
      no_speech: 'कुछ सुनाई नहीं दिया। माइक दबाकर फिर बोलें।',
      net_err: 'आवाज़ सेवा उपलब्ध नहीं है। कृपया लिखें।',
      r_error: 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें।',
      r_find: 'आपके नज़दीक के केंद्र खोल रहा हूँ।',
      r_open_now: 'अभी खुले केंद्र ये हैं।',
      r_services: 'ये सेवाएँ हैं।',
      r_status: 'आपके अनुरोध और उनकी स्थिति खोल रहा हूँ।',
      r_complaint: 'शिकायत फ़ॉर्म खोल रहा हूँ। केंद्र चुनें और बताएँ क्या हुआ।',
      r_support: 'हेल्पलाइन से संपर्क करने की जानकारी यह है।',
      r_home: 'होम स्क्रीन पर वापस।',
      r_exit: 'ठीक है। ज़रूरत हो तो माइक दबाकर बुला लें।',
      r_unknown: 'मुझे समझ नहीं आया। ऐसा कहें: “2000 निकालने हैं”, “नज़दीकी केंद्र”, या “मेरी स्थिति”।',
      r_help_none: 'इसके लिए केंद्र ऑपरेटर से पूछें या हेल्पलाइन पर कॉल करें।',
      r_pick_csp: 'पहले इस सूची से अपना नज़दीकी केंद्र चुनें। फिर मैं आपका {svc} फ़ॉर्म खोल दूँगा।',
      r_form_open: '{csp} के लिए आपका {svc} फ़ॉर्म खुल गया है। विवरण जाँचें, फिर रिव्यू दबाएँ।',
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

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const TTS = ('speechSynthesis' in window) && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;

  let state = 'idle';            // idle | listening | thinking | speaking
  let mode = SR ? 'voice' : 'text';
  let speakOn = true;
  let rec = null;
  let heardFinal = '';
  let pending = null;            // a form the customer asked for before choosing a kiosk
  let lastReply = '';
  let els = {};

  function zt(key, vars) {
    const t = STR[currentLang] || {};
    let s = t[key] != null ? t[key] : (STR.en[key] != null ? STR.en[key] : key);
    if (vars) Object.keys(vars).forEach(k => { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }

  // ---------- DOM ----------
  function build() {
    const chips = CHIPS.map(([k, phrase]) =>
      `<button type="button" class="zui-chip" data-zt="${k}" data-phrase="${phrase}" onclick="zui.chip(this)"></button>`).join('');
    const bar = document.createElement('div');
    bar.className = 'zui-bar';
    bar.id = 'zuiBar';
    bar.setAttribute('role', 'button');
    bar.tabIndex = 0;
    bar.setAttribute('aria-expanded', 'false');
    bar.setAttribute('aria-controls', 'zuiPanel');
    bar.innerHTML = `
      <span class="zui-bar-mic" aria-hidden="true">🎤</span>
      <span class="zui-bar-text">
        <span class="zui-bar-title" id="zuiBarTitle"></span>
        <span class="zui-bar-last" id="zuiBarLast"></span>
      </span>
      <span class="zui-bar-stop" id="zuiBarStop" role="button" tabindex="0" hidden onclick="event.stopPropagation(); zui.stop()"></span>`;
    bar.addEventListener('click', () => zui.open());
    bar.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zui.open(); } });
    document.body.appendChild(bar);

    const panel = document.createElement('section');
    panel.className = 'zui-panel';
    panel.id = 'zuiPanel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-labelledby', 'zuiTitle');
    panel.dataset.state = 'idle';
    panel.innerHTML = `
      <div class="zui-head">
        <div class="zui-head-text">
          <h2 id="zuiTitle" data-zt="title"></h2>
          <p data-zt="sub"></p>
        </div>
        <span class="zui-status" aria-live="polite"><span class="zui-dot" aria-hidden="true"></span><span id="zuiStatus"></span></span>
        <button type="button" class="zui-exit" data-zt="exit" onclick="zui.exit()"></button>
      </div>
      <div class="zui-log" id="zuiLog" role="log" aria-live="polite"></div>
      <div class="zui-chips" id="zuiChips">${chips}</div>
      <div class="zui-foot">
        <div class="zui-tabs" role="group" aria-label="Input mode">
          <button type="button" class="zui-tab" id="zuiTabVoice" data-zt="tab_voice" onclick="zui.mode('voice')"></button>
          <button type="button" class="zui-tab" id="zuiTabText" data-zt="tab_text" onclick="zui.mode('text')"></button>
        </div>
        <div class="zui-voice" id="zuiVoice">
          <button type="button" class="zui-mic" id="zuiMic" data-zt-aria="mic_label" aria-pressed="false" onclick="zui.toggleMic()">🎤</button>
          <p class="zui-hint" data-zt="hint_voice"></p>
        </div>
        <form class="zui-textrow zui-hidden" id="zuiText" onsubmit="zui.sendText(event)">
          <input class="zui-input" id="zuiInput" type="text" autocomplete="off" enterkeyhint="send" data-zt-ph="type_ph" />
          <button type="submit" class="zui-btn" data-zt="send"></button>
        </form>
        <div class="zui-foot-row">
          <label><input type="checkbox" id="zuiSpeak" checked onchange="zui.speakToggle(this.checked)"/><span data-zt="read_aloud"></span></label>
          <button type="button" class="zui-btn ghost zui-hidden" id="zuiStop2" data-zt="stop" onclick="zui.stop()"></button>
        </div>
      </div>`;
    document.body.appendChild(panel);

    els = {
      bar, panel,
      barTitle: document.getElementById('zuiBarTitle'),
      barLast: document.getElementById('zuiBarLast'),
      barStop: document.getElementById('zuiBarStop'),
      log: document.getElementById('zuiLog'),
      status: document.getElementById('zuiStatus'),
      mic: document.getElementById('zuiMic'),
      voice: document.getElementById('zuiVoice'),
      text: document.getElementById('zuiText'),
      input: document.getElementById('zuiInput'),
      tabVoice: document.getElementById('zuiTabVoice'),
      tabText: document.getElementById('zuiTabText'),
      speak: document.getElementById('zuiSpeak'),
      stop2: document.getElementById('zuiStop2'),
      chips: document.getElementById('zuiChips')
    };
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') zui.collapse(); });
    addBot(zt('greet'));
    zuiApplyLabels();
    setMode(mode);
  }

  function zuiApplyLabels() {
    if (!els.panel) return;
    document.querySelectorAll('#zuiBar [data-zt], #zuiPanel [data-zt]').forEach(el => { el.textContent = zt(el.dataset.zt); });
    document.querySelectorAll('#zuiPanel [data-zt-ph]').forEach(el => { el.placeholder = zt(el.dataset.ztPh); });
    document.querySelectorAll('#zuiPanel [data-zt-aria]').forEach(el => { el.setAttribute('aria-label', zt(el.dataset.ztAria)); });
    els.barTitle.textContent = zt('bar_title');
    els.barStop.textContent = zt('stop');
    els.speak.checked = speakOn;
    setState(state);
  }

  function setState(s) {
    state = s;
    if (!els.panel) return;
    els.panel.dataset.state = s;
    els.status.textContent = zt({ idle: 'st_ready', listening: 'st_listening', thinking: 'st_thinking', speaking: 'st_speaking' }[s]);
    const busy = s === 'listening' || s === 'speaking';
    els.stop2.classList.toggle('zui-hidden', !busy);
    els.barStop.hidden = !busy;
    els.mic.setAttribute('aria-pressed', s === 'listening' ? 'true' : 'false');
    els.bar.setAttribute('aria-label', zt('bar_title'));
  }

  function setMode(m) {
    if (m === 'voice' && !SR) m = 'text';
    mode = m;
    if (!els.panel) return;
    els.voice.classList.toggle('zui-hidden', m !== 'voice');
    els.text.classList.toggle('zui-hidden', m !== 'text');
    els.tabVoice.setAttribute('aria-pressed', m === 'voice' ? 'true' : 'false');
    els.tabText.setAttribute('aria-pressed', m === 'text' ? 'true' : 'false');
    els.tabVoice.disabled = !SR;
    if (m === 'text') els.input.focus();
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
    if (els.barLast) els.barLast.textContent = text;
  }

  // ---------- open / close ----------
  function open() {
    if (!els.panel) build();
    els.panel.classList.add('open');
    els.bar.setAttribute('aria-expanded', 'true');
    els.log.scrollTop = els.log.scrollHeight;
    setTimeout(() => (mode === 'voice' && SR ? els.mic : els.input).focus(), 50);
  }
  function collapse() {
    if (!els.panel) return;
    if (state === 'listening') stopListening();
    els.panel.classList.remove('open');
    els.bar.setAttribute('aria-expanded', 'false');
    els.bar.focus();
  }

  // ---------- speech in ----------
  function stopListening() {
    try { if (rec) rec.abort(); } catch (e) { /* already stopped */ }
  }
  function toggleMic() {
    if (state === 'listening') return stopListening();
    startListening();
  }
  function startListening() {
    if (!SR) return addBot(zt('mic_unsupported'));
    stopSpeaking();
    stopListening();
    heardFinal = '';
    rec = new SR();
    rec.lang = BCP47[currentLang] || 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setState('listening');
    rec.onresult = e => {
      const text = Array.from(e.results).map(r => r[0].transcript).join(' ').trim();
      if (e.results[e.results.length - 1].isFinal) heardFinal = text;
      else els.input.value = text;
    };
    rec.onend = () => {
      const said = heardFinal;
      heardFinal = '';
      setState('idle');
      if (said) ask(said, 'voice');
    };
    rec.onerror = e => {
      heardFinal = '';
      const key = e.error === 'no-speech' ? 'no_speech'
        : (e.error === 'not-allowed' || e.error === 'service-not-allowed') ? 'mic_denied'
        : e.error === 'aborted' ? null : 'net_err';
      setState('idle');
      if (key) addBot(zt(key));
    };
    try { rec.start(); } catch (e) { setState('idle'); addBot(zt('mic_unsupported')); }
  }

  // ---------- speech out ----------
  function speak(text) {
    if (!speakOn || !TTS || !text) return;
    TTS.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const lang = BCP47[currentLang] || 'en-IN';
    u.lang = lang;
    u.rate = 0.95;
    const voices = TTS.getVoices ? TTS.getVoices() : [];
    const v = voices.find(x => x.lang === lang) || voices.find(x => x.lang.split('-')[0] === currentLang);
    if (v) u.voice = v;
    u.onstart = () => setState('speaking');
    u.onend = u.onerror = () => { if (state === 'speaking') setState('idle'); };
    TTS.speak(u);
  }
  function stopSpeaking() {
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
    let res;
    try {
      res = await fetch(API + '/api/zero-ui/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, lang: currentLang })
      });
    } catch (e) {
      setState('idle');
      return addBot(zt('net_err'));
    }
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      setState('idle');
      return addBot(zt('r_error'));
    }
    const reply = perform(out);
    setState('idle');
    addBot(reply);
    if (source === 'voice' || speakOn) speak(reply);
  }

  // Runs the screen the intent names. Returns the text to show and speak.
  // Screen-changing intents collapse the panel so the kiosk page is visible.
  function perform(out) {
    const intent = out.intent;
    const s = out.slots || {};
    const act = fn => { collapse(); return fn(); };
    switch (intent) {
      case 'WITHDRAW': case 'DEPOSIT': case 'TRANSFER': case 'OPEN_ACCOUNT':
        return act(() => startForm(intent, s));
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

  function setField(id, value) {
    const el = document.getElementById(id);
    if (!el || !value) return false;
    el.value = value;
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
      if (setField('dName', s.name)) { faSchedule('depositScreen'); filled.push(zt('fld_name')); }
      if (!s.name) missing.push(zt('r_ask_name'));
    } else if (intent === 'OPEN_ACCOUNT') {
      if (setField('oName', s.name)) filled.push(zt('fld_name'));
      if (!s.name) missing.push(zt('r_ask_name'));
    }
    const parts = [zt('r_form_open', { svc: label, csp: picked.name })];
    if (intent === 'DEPOSIT') parts.push(zt('r_deposit_hint'));
    if (filled.length) parts.push(zt('r_filled', { what: filled.join(', ') }));
    parts.push(...missing);
    return parts.join(' ');
  }

  // A form asked for before a kiosk was chosen continues once the customer taps a kiosk.
  const baseSelectCsp = window.selectCsp;
  window.selectCsp = function (id) {
    baseSelectCsp(id);
    if (pending && picked && picked.id === id) {
      const p = pending;
      pending = null;
      const reply = startForm(p.intent, p.slots);
      if (els.panel) addBot(reply);
      speak(reply);
    }
  };

  // ---------- public API for the inline handlers ----------
  window.zui = {
    open,
    collapse,
    exit() {
      collapse();
      addBot(zt('r_exit'));
    },
    mode(m) { setMode(m); },
    toggleMic,
    stop() { stopListening(); stopSpeaking(); },
    speakToggle(on) { speakOn = !!on; if (!on) stopSpeaking(); },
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

  // Build on load. The page is fully parsed by the time this script runs.
  build();
  // Start collapsed; the bar is the entry point
  els.bar.setAttribute('aria-expanded', 'false');
})();
