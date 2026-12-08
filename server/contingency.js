/**
 * AI Closure Contingency Agent
 *
 * When a CSP closes, or its operator goes offline during opening hours, the requests waiting there
 * are not left stuck. The agent:
 *  1. Works out why (operator's status reason, holidays, or "not online").
 *  2. Waits for a stated reason to be shown straight away; with no reason it waits OFFLINE_ESCALATE_MIN
 *     minutes before acting.
 *  3. Offers the customer three choices: move to a nearby open CSP (full details sent), keep waiting for
 *     this CSP, or cancel. The recommended choice follows this CSP's own closure history. If no CSP is
 *     open nearby, it recommends waiting and says so.
 *  4. Learns from each closure (cause, length, customer choices) and keeps one log entry per closure.
 *  5. Raises cases it cannot settle to a human (helpdesk alerts): no nearby CSP, unknown cause,
 *     a request with no customer to notify, and an offer left undecided for UNDECIDED_HOURS.
 *
 * Rules and history only. The customer makes the final choice.
 */

const OFFLINE_ESCALATE_MIN = 60;
const NEARBY_OPTIONS = 3;
const UNDECIDED_HOURS = 4;
const ACTIVE = ['PENDING_OPERATOR_VERIFICATION', 'IN_PROGRESS', 'WAITING_FOR_CASH'];
const CLOSED_STATUSES = ['CLOSED', 'TEMPORARILY_UNAVAILABLE'];
const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const LEARN_WINDOW_MS = 30 * 24 * 3600 * 1000;

// Reason categories, read from the operator's own words (unstructured text)
const CAUSES = [
  { category: 'POWER', re: /power|electric|current|generator|inverter|load/i, usual: 'Power problems are usually short.' },
  { category: 'SYSTEM', re: /network|internet|connect|system|server|software|router|biometric|machine|printer|cash ?machine/i, usual: 'System problems are usually fixed within the hour.' },
  { category: 'EMERGENCY', re: /emergency|fire|flood|police|security|accident|rain|water|medical|riot|strike/i, usual: 'The operator says this is an emergency, so it may take longer.' },
  { category: 'CASH', re: /cash|money|currency|vault|bank holiday/i, usual: 'The CSP is waiting for cash.' },
  { category: 'STAFFING', re: /staff|operator|leave|sick|absent|personal|lunch|break/i, usual: 'The operator is unavailable for a while.' },
  { category: 'PLANNED', re: /holiday|festival|closed for|maintenance|audit|training/i, usual: 'This is a planned closure.' }
];

const istDate = nowMs => new Date(nowMs + IST_OFFSET_MS).toISOString().slice(0, 10);
const istMinutes = nowMs => {
  const d = new Date(nowMs + IST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
// Opening hours: 09:00 to 19:00 IST, Monday to Saturday (matches the CSP schedule)
function isOperatingNow(nowMs) {
  const day = new Date(nowMs + IST_OFFSET_MS).getUTCDay();
  const m = istMinutes(nowMs);
  return day !== 0 && m >= 9 * 60 && m < 19 * 60;
}

function causeOf(text) {
  const t = String(text || '');
  if (!t.trim()) return null;
  for (const c of CAUSES) if (c.re.test(t)) return c;
  return { category: 'OTHER', usual: 'The operator gave a reason, but it does not match a known category.' };
}

// What is wrong with this CSP right now, and whether it is explained.
// Returns null when the CSP is working.
function diagnose(db, csp, nowMs) {
  if (CLOSED_STATUSES.includes(csp.status)) {
    const onHoliday = (csp.holidays || []).includes(istDate(nowMs));
    const reason = csp.statusReason || (onHoliday ? 'Closed for holiday today' : null);
    const cause = causeOf(reason);
    return { kind: 'CLOSED', explained: !!cause, reason: reason || null, category: cause ? cause.category : 'UNKNOWN',
      usual: cause ? cause.usual : null, offlineMin: null };
  }
  // Open on paper, but the operator's page has been silent during opening hours
  if (csp.status === 'OPEN' && csp.lastSeenAt && isOperatingNow(nowMs)) {
    const silentMin = (nowMs - Date.parse(csp.lastSeenAt)) / 60000;
    if (silentMin >= OFFLINE_ESCALATE_MIN) {
      return { kind: 'NOT_ONLINE', explained: false, reason: null, category: 'NOT_ONLINE', usual: 'The operator has not been online for a long time.', offlineMin: Math.round(silentMin) };
    }
  }
  return null;
}

// Closure history for this CSP (learning)
function closureHistory(db, cspId, nowMs) {
  return (db.closureLog || []).filter(e => e.cspId === cspId && nowMs - Date.parse(e.endedAt || e.startedAt) <= LEARN_WINDOW_MS);
}
function median(xs) {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Nearby open CSPs that can take this request, nearest first, with full details for the customer
function nearbyOptions(db, csp, request, freeCashFor, km) {
  const amount = Number((request.details && (request.details.total || request.details.amount)) || 0);
  const isWithdrawal = /^cash withdrawal/i.test(request.serviceType || '');
  return (db.csps || [])
    .filter(c => c.id !== csp.id && c.status === 'OPEN' && c.coordinates)
    .filter(c => !isWithdrawal || freeCashFor(c) >= amount)
    .map(c => ({ csp: c, km: km(csp.coordinates, c.coordinates) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, NEARBY_OPTIONS)
    .map(({ csp: c, km: d }) => ({
      cspId: c.id, name: c.name, address: c.address || null, landmark: c.landmark || null,
      phone: c.operatorPhone || c.phone || null, operatorName: c.operatorName || null,
      hours: c.operatingHours || null, days: c.operatingDays || null,
      distanceKm: Math.round(d * 10) / 10,
      cashAvailable: isWithdrawal ? true : null
    }));
}

// Which choice to recommend: if this CSP's past closures were short, waiting is best; otherwise moving
function recommendFor(db, csp, nowMs) {
  const past = closureHistory(db, csp.id, nowMs).map(e => e.durationMin).filter(x => x != null);
  const med = median(past);
  if (med != null && med <= OFFLINE_ESCALATE_MIN) return { choice: 'WAIT', basis: `Past closures here lasted about ${Math.round(med)} min, so waiting is usually fine.` };
  if (med != null) return { choice: 'MOVE', basis: `Past closures here lasted about ${Math.round(med)} min, so moving is usually quicker.` };
  return { choice: 'MOVE', basis: 'No closure history here yet, so moving to a nearby CSP is the safest choice.' };
}

function reasonLine(diag) {
  if (diag.kind === 'NOT_ONLINE') return `${diag.usual} It has been offline for ${diag.offlineMin} minutes and no reason was given.`;
  if (!diag.reason) return 'It is closed. The operator has not given a reason for the closure.';
  return `It is closed (${diag.reason}). ${diag.usual || ''}`.trim();
}

// Builds the customer's message with the choices. With no open CSP nearby, it offers no move.
function offerMessage(csp, request, diag, options, rec) {
  if (!options.length) {
    return `Your request ${request.id} at ${csp.name} is on hold. ${reasonLine(diag)} ` +
      `No other open counter is nearby right now, so moving is not possible. ` +
      `We suggest you keep waiting at ${csp.name}, or cancel the request.`;
  }
  const lines = options.map((o, i) => `${i + 1}) Move to ${o.name} (${o.distanceKm} km away${o.address ? ', ' + o.address : ''}${o.phone ? ', phone ' + o.phone : ''}).`);
  return `Your request ${request.id} at ${csp.name} is on hold. ${reasonLine(diag)} Please choose: ` +
    lines.join(' ') + ' ' +
    `Or keep waiting at ${csp.name}, or cancel the request. Recommended: ${rec.choice === 'WAIT' ? 'keep waiting' : 'move'}. ${rec.basis}`;
}

// Raises a case to a human. One alert per type and request, so a repeated run adds nothing.
// Returns true when a new alert was added.
function alertHuman(db, nowMs, type, requestId, cspId, detail) {
  db.helpdeskAlerts = db.helpdeskAlerts || [];
  if (db.helpdeskAlerts.some(a => a.type === type && a.requestId === requestId)) return false;
  db.helpdeskAlerts.push({ id: `HD-${nowMs.toString(36).toUpperCase()}-${db.helpdeskAlerts.length}`, type, requestId, cspId,
    detail, time: new Date(nowMs).toISOString(), handled: false });
  return true;
}

// Decides, for every active request, what the agent should do now.
// notify(db, {...}) writes a customer notice (supplied by the server so this module stays pure).
function runContingency(db, nowMs, freeCashFor, km, notify) {
  db.closureLog = db.closureLog || [];
  db.cspEpisodes = db.cspEpisodes || {};
  let changed = 0;

  for (const csp of db.csps) {
    const diag = diagnose(db, csp, nowMs);
    const episode = db.cspEpisodes[csp.id];
    if (!diag) {
      if (episode) {
        // The CSP is working again: log this closure once, and tell customers still waiting
        const endedAt = new Date(nowMs).toISOString();
        db.closureLog.push({ cspId: csp.id, cause: episode.category, startedAt: episode.startedAt, endedAt,
          durationMin: Math.round((nowMs - Date.parse(episode.startedAt)) / 60000), requests: episode.requests || 0,
          choices: episode.choices || {} });
        for (const r of db.serviceRequests) {
          if (r.targetCspId !== csp.id || !r.contingency) continue;
          if (['WAITING', 'OFFERED'].includes(r.contingency.state)) {
            notify(db, { customerId: r.details && r.details.customerId, cspId: csp.id, requestId: r.id, type: 'CSP_OPEN_AGAIN',
              title: `${csp.name} is open again`,
              message: `${csp.name} is open again, so your request ${r.id} continues there. You do not need to do anything.` });
            r.contingency.state = 'RESOLVED';
            r.contingency.resolvedAt = endedAt;
            changed++;
          }
        }
        delete db.cspEpisodes[csp.id];
        changed++;
      }
      continue;
    }
    if (!episode) {
      db.cspEpisodes[csp.id] = { startedAt: new Date(nowMs).toISOString(), category: diag.category, requests: 0 };
    }
    const ep = db.cspEpisodes[csp.id];
    const waiting = db.serviceRequests.filter(r => r.targetCspId === csp.id && ACTIVE.includes(r.status));
    for (const r of waiting) {
      const sinceStartMin = (nowMs - Date.parse(ep.startedAt)) / 60000;
      // Explained closures are offered straight away; unexplained ones after the escalation time.
      // A closed CSP with no reason waits the escalation time; 'not online' was already silent for that long
      if (!diag.explained && diag.kind === 'CLOSED' && sinceStartMin < OFFLINE_ESCALATE_MIN) continue;
      // Only a request that already has an open choice is left alone. A moved, resolved or cancelled one can be offered again.
      if (r.contingency && (r.contingency.state === 'OFFERED' || r.contingency.state === 'WAITING')) continue;
      const customerId = r.details && r.details.customerId;
      if (!customerId) {
        if (alertHuman(db, nowMs, 'NO_CUSTOMER_ID', r.id, csp.id, 'The request has no customer ID, so the customer cannot be reached.')) changed++;
        continue;
      }
      const options = nearbyOptions(db, csp, r, freeCashFor, km);
      const rec = options.length ? recommendFor(db, csp, nowMs)
        : { choice: 'WAIT', basis: 'Moving needs an open counter, and there is none nearby right now.' };
      r.contingency = {
        state: 'OFFERED', cause: diag.category, reason: diag.reason, offeredAt: new Date(nowMs).toISOString(),
        episodeStart: ep.startedAt, cspId: csp.id, options, recommended: rec.choice, basis: rec.basis, chosen: null
      };
      r.auditTrail = r.auditTrail || [];
      r.auditTrail.push({ time: new Date(nowMs).toISOString(), action: `AI Closure Agent: ${csp.name} is ${diag.kind === 'NOT_ONLINE' ? 'offline' : 'closed'}. Options sent to the customer.`, actor: 'AI_AGENT_CLOSURE' });
      notify(db, { customerId, cspId: csp.id, requestId: r.id, type: 'CSP_CLOSED_OPTIONS',
        title: `Your request at ${csp.name} needs your choice`,
        message: offerMessage(csp, r, diag, options, rec), options: options.map(o => ({ cspId: o.cspId, name: o.name })) });
      if (!options.length && alertHuman(db, nowMs, 'NO_OPTIONS', r.id, csp.id, 'No open CSP nearby can take this request.')) changed++;
      if ((diag.category === 'UNKNOWN' || diag.category === 'OTHER') &&
          alertHuman(db, nowMs, 'UNKNOWN_CAUSE', r.id, csp.id, 'The operator gave no reason, or one that matches no known category. Please categorise it.')) changed++;
      ep.requests = (ep.requests || 0) + 1;
      changed++;
    }
  }

  // Offers the customer has not answered for UNDECIDED_HOURS go to a human
  for (const r of db.serviceRequests) {
    const c = r.contingency;
    if (!c || c.state !== 'OFFERED' || !c.offeredAt) continue;
    if (nowMs - Date.parse(c.offeredAt) >= UNDECIDED_HOURS * 3600 * 1000) {
      if (alertHuman(db, nowMs, 'UNDECIDED_4H', r.id, r.targetCspId, `No choice from the customer for ${UNDECIDED_HOURS} hours after the offer.`)) changed++;
    }
  }
  return changed;
}

// The customer's choice: MOVE (to one of the offered CSPs), WAIT or CANCEL.
// After a WAIT the customer may still MOVE or CANCEL. A second WAIT is refused.
function applyChoice(db, request, choice, cspId, freeCashFor, nowMs, notify, holdIfNoCash) {
  const c = request.contingency;
  const open = !!c && (c.state === 'OFFERED' || (c.state === 'WAITING' && choice !== 'WAIT'));
  if (!open) return { ok: false, status: 409, error: 'There is no open choice for this request.' };
  const csp = db.csps.find(x => x.id === request.targetCspId);
  const episode = (db.cspEpisodes || {})[request.targetCspId];
  const at = new Date(nowMs).toISOString();
  const audit = (action) => { request.auditTrail = request.auditTrail || []; request.auditTrail.push({ time: at, action, actor: 'CUSTOMER' }); };
  const countChoice = () => {
    if (!episode) return;
    episode.choices = episode.choices || {};
    episode.choices[choice] = (episode.choices[choice] || 0) + 1;
  };

  if (choice === 'MOVE') {
    const opt = (c.options || []).find(o => o.cspId === cspId);
    if (!opt) return { ok: false, status: 400, error: 'Please choose one of the CSPs offered.' };
    const target = db.csps.find(x => x.id === opt.cspId);
    if (!target || target.status !== 'OPEN') return { ok: false, status: 409, error: 'That CSP is no longer open. Please choose another option.' };
    const from = request.targetCspId;
    request.targetCspId = target.id;
    request.movedFrom = from;
    c.state = 'MOVED'; c.chosen = 'MOVE'; c.chosenAt = at; c.movedTo = target.id;
    audit(`Moved to ${target.name} by the customer after closure at ${csp ? csp.name : from}`);
    countChoice();
    const isWithdrawal = /^cash withdrawal/i.test(request.serviceType || '');
    let held = false;
    if (isWithdrawal && holdIfNoCash) held = holdIfNoCash(db, request, target, freeCashFor(target));
    notify(db, { customerId: request.details && request.details.customerId, cspId: target.id, requestId: request.id, type: 'CSP_ASSIGNED',
      title: `Your request is now at ${target.name}`,
      message: `Your request ${request.id} is assigned to ${target.name}. Address: ${target.address || 'see the CSP page'}` +
        `${target.landmark ? ', near ' + target.landmark : ''}. Phone: ${target.operatorPhone || target.phone || 'not listed'}. ` +
        `Operator: ${target.operatorName || 'CSP operator'}. Hours: ${target.operatingHours || 'see the CSP page'}` +
        `${target.operatingDays ? ', ' + target.operatingDays : ''}. ${held ? 'The cash for this withdrawal is not ready yet, so it is held until cash is available. ' : ''}` +
        `Please visit or wait for the operator there. You do not need to submit the request again.`,
      options: [] });
    return { ok: true, request, moved: target.id, held };
  }
  if (choice === 'WAIT') {
    c.state = 'WAITING'; c.chosen = 'WAIT'; c.chosenAt = at;
    audit(`Customer chose to wait for ${csp ? csp.name : request.targetCspId} to open`);
    countChoice();
    notify(db, { customerId: request.details && request.details.customerId, cspId: request.targetCspId, requestId: request.id, type: 'CSP_WAITING',
      title: 'We will tell you when it opens', message: `Your request ${request.id} stays at ${csp ? csp.name : request.targetCspId}. We will notify you here as soon as it is open again.`, options: [] });
    return { ok: true, request };
  }
  if (choice === 'CANCEL') {
    c.state = 'CANCELLED'; c.chosen = 'CANCEL'; c.chosenAt = at;
    request.status = 'REJECTED';
    request.cancelledByCustomer = true;
    audit('Cancelled by the customer after closure');
    countChoice();
    notify(db, { customerId: request.details && request.details.customerId, cspId: request.targetCspId, requestId: request.id, type: 'REQUEST_CANCELLED',
      title: 'Request cancelled', message: `Your request ${request.id} has been cancelled as you asked. You can submit a new request at any time.`, options: [] });
    return { ok: true, request };
  }
  return { ok: false, status: 400, error: 'Choice must be MOVE, WAIT or CANCEL.' };
}

module.exports = { diagnose, nearbyOptions, recommendFor, offerMessage, runContingency, applyChoice, isOperatingNow, causeOf, OFFLINE_ESCALATE_MIN, UNDECIDED_HOURS, CAUSES };
