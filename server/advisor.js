/**
 * AI Cash Queue Agent
 *
 * Goal: finish as many queued requests as possible within SLA_MINUTES of submission,
 * while keeping the kiosk's cash feasible.
 *
 * Capabilities
 *  - Learning:       service times are learned from this CSP's own completed requests
 *                    (operator "Start serving" -> "Mark completed"), by median, once there are enough samples.
 *  - Memory:         learned times live in the stored request history, so they survive restarts.
 *  - Planning:       three candidate orders are simulated with the cash and the estimated times;
 *                    the one projected to finish the most requests on time is chosen.
 *  - Reasoning:      every queue item carries a plain-language reason.
 *  - Actions:        the agent chooses operator actions from the situation.
 *  - Feedback:       estimates are compared with actual times and the error is reported.
 *  - Unexpected:     unknown service types, missing amounts, stalled requests, missing float and empty cash
 *                    are each detected and reported, not ignored.
 *
 * Rules and statistics only. No language model is used here.
 */

const DEFAULT_MINUTES = { deposit: 4, withdrawal: 4, transfer: 8, account: 15, other: 3 };
const SLA_MINUTES = 60;           // every request should be finished within this many minutes of submission
const URGENT_MIN = 15;            // a request with this many minutes or fewer left jumps to the front
const LEARN_MIN_SAMPLES = 3;      // learn a service's time only after this many completed examples
const LEARN_WINDOW_DAYS = 30;     // only recent completions count
const LEARN_MAX_SAMPLES = 50;     // at most this many recent examples per service
const SANE_MIN = 0.5, SANE_MAX = 45; // minutes. Outside this range is treated as a forgotten or mistimed request
const STALL_FACTOR = 2;           // in progress for more than this multiple of the estimate = check it
const LOW_CASH = 15000;           // same threshold the cash telemetry uses
const BUSY_QUEUE = 5;             // this many waiting = busy
const NON_CASH_OFFER = 'passbook printing, balance enquiry, Aadhaar seeding & update, bill payments, account opening';
const OPEN_STATUSES = ['PENDING_OPERATOR_VERIFICATION', 'IN_PROGRESS'];
const HELD = 'WAITING_FOR_CASH';
const MINUTES = DEFAULT_MINUTES; // kept for existing imports

const kindOf = r => {
  const t = (r.serviceType || '').toLowerCase();
  if (/^cash deposit/.test(t)) return 'deposit';
  if (/^cash withdrawal/.test(t)) return 'withdrawal';
  if (/^money transfer/.test(t)) return 'transfer';
  if (/account/.test(t)) return 'account';
  return 'other';
};
const amountOf = r => Number((r.details && (r.details.total || r.details.amount)) || 0);
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const round1 = n => Math.round(n * 10) / 10;
const median = xs => {
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// The 60-minute target runs from submission
const deadlineOf = r => new Date(r.createdAt).getTime() + SLA_MINUTES * 60000;

// ---- Learning: service times from this CSP's own completed history ----
function learnEstimates(db, csp, nowMs) {
  const since = nowMs - LEARN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const byKind = {};
  for (const r of db.serviceRequests) {
    if (r.targetCspId !== csp.id || r.status !== 'COMPLETED' || !r.startedAt || !r.completedAt) continue;
    const done = Date.parse(r.completedAt), start = Date.parse(r.startedAt);
    if (!(done >= since)) continue;
    const m = (done - start) / 60000;
    if (!(m >= SANE_MIN && m <= SANE_MAX)) continue;
    const k = kindOf(r);
    (byKind[k] = byKind[k] || []).push({ m, at: done });
  }
  const estimates = {};
  for (const k of Object.keys(DEFAULT_MINUTES)) {
    const recent = (byKind[k] || []).sort((a, b) => b.at - a.at).slice(0, LEARN_MAX_SAMPLES).map(x => x.m);
    if (recent.length >= LEARN_MIN_SAMPLES) {
      estimates[k] = { minutes: round1(median(recent)), source: 'learned', samples: recent.length };
    } else {
      estimates[k] = { minutes: DEFAULT_MINUTES[k], source: 'default', samples: recent.length };
    }
  }
  return estimates;
}

// Feedback: how far the current estimates are from recent actual service times
function estimateAccuracy(db, csp, estimates, nowMs) {
  const since = nowMs - LEARN_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const errs = [];
  for (const r of db.serviceRequests) {
    if (r.targetCspId !== csp.id || r.status !== 'COMPLETED' || !r.startedAt || !r.completedAt) continue;
    const done = Date.parse(r.completedAt);
    const m = (done - Date.parse(r.startedAt)) / 60000;
    if (!(done >= since) || !(m >= SANE_MIN && m <= SANE_MAX)) continue;
    errs.push(Math.abs(estimates[kindOf(r)].minutes - m));
  }
  if (!errs.length) return { samples: 0, meanAbsErrorMinutes: null };
  return { samples: errs.length, meanAbsErrorMinutes: round1(errs.reduce((s, x) => s + x, 0) / errs.length) };
}

// ---- Planning: simulate an order with the cash in hand ----
function simulate(list, cashAvail, nowMs) {
  let free = cashAvail;
  const serve = [];
  let blocked = [];
  for (const it of list) {
    if (it.kind === 'withdrawal') {
      if (it.amount <= free) { free -= it.amount; serve.push(it); } else blocked.push(it);
    } else {
      if (it.kind === 'deposit') free += it.amount;
      serve.push(it);
    }
  }
  // Deposits later in the order may have freed enough cash for a set-aside withdrawal: retry in order
  blocked = blocked.filter(it => {
    if (it.amount <= free) { free -= it.amount; serve.push(it); return false; }
    return true;
  });
  let eta = 0, onTime = 0;
  const timed = serve.map(it => {
    const finish = eta + it.minutes;
    const projected = nowMs + finish * 60000;
    const ok = it.minutesLeft > 0 && projected <= it.deadline;
    if (ok) onTime++;
    const row = { it, etaMinutes: eta, projectedFinish: projected, onTime: ok };
    eta += it.minutes;
    return row;
  });
  return { serve: timed, blocked, eta, onTime };
}

// Priority order: deposits that are urgent or needed to pay the withdrawals (cash short) first, largest first;
// then other urgent requests; then the remaining deposits; then withdrawals (smallest first); then other services.
function priorityOrder(items, cashShort) {
  const rank = it => {
    if (it.kind === 'deposit' && (it.urgent || cashShort)) return 0;
    if (it.urgent) return 1;
    return it.kind === 'deposit' ? 2 : it.kind === 'withdrawal' ? 3 : 4;
  };
  return items.slice().sort((a, b) => {
    const d = rank(a) - rank(b);
    if (d) return d;
    if (a.kind === 'deposit' && b.kind === 'deposit' && a.amount !== b.amount) return b.amount - a.amount;
    if (a.kind === 'withdrawal' && b.kind === 'withdrawal' && a.amount !== b.amount) return a.amount - b.amount;
    if (a.kind === 'other' && b.kind === 'other' && a.minutes !== b.minutes) return a.minutes - b.minutes;
    return a.deadline - b.deadline;
  });
}

// Plain reason for one item, so the operator can see why it is where it is
function reasonFor(it, status, cashShort) {
  const parts = [];
  if (it.amountMissing) parts.push('amount missing, check the form');
  if (it.stalled) parts.push(`in progress ${Math.round(it.stalledMin)} min, longer than the ${it.minutes} min estimate`);
  if (status === 'BLOCKED_CASH') {
    parts.push(`needs ${inr(it.amount)} but the kiosk has less; set aside until a deposit covers it`);
    return parts.join('; ');
  }
  if (it.urgent) parts.push(`urgent, ${it.minutesLeft} min left`);
  if (it.kind === 'deposit') parts.push(cashShort ? `deposit ${inr(it.amount)} adds cash needed for withdrawals` : `deposit ${inr(it.amount)} adds cash`);
  else if (it.kind === 'withdrawal') parts.push(`withdrawal ${inr(it.amount)} paid from cash`);
  else parts.push(`${it.kind} request, about ${it.minutes} min`);
  if (it.minutesLeft <= 0) parts.push('past the 60-minute target');
  return parts.join('; ');
}

// cash = { cashAvailable, floatSet }; nowMs is injectable for tests
function buildAdvisor(db, csp, cash, nowMs = Date.now()) {
  const queued = db.serviceRequests.filter(r => r.targetCspId === csp.id && OPEN_STATUSES.includes(r.status));
  const held = db.serviceRequests.filter(r => r.targetCspId === csp.id && r.status === HELD);
  const estimates = learnEstimates(db, csp, nowMs);

  const items = queued.concat(held).map(r => {
    const kind = kindOf(r);
    const amount = amountOf(r);
    const deadline = deadlineOf(r);
    const minutesLeft = Math.round((deadline - nowMs) / 60000);
    const stalledMin = r.startedAt ? (nowMs - Date.parse(r.startedAt)) / 60000 : null;
    const minutes = estimates[kind].minutes;
    return {
      r, kind, amount, deadline, minutesLeft, minutes,
      urgent: minutesLeft <= URGENT_MIN,
      amountMissing: (kind === 'deposit' || kind === 'withdrawal') && !(amount > 0),
      stalledMin,
      stalled: r.status === 'IN_PROGRESS' && stalledMin != null && stalledMin > STALL_FACTOR * minutes,
      held: r.status === HELD
    };
  });

  const pendingWithdrawals = items.filter(it => it.kind === 'withdrawal').reduce((s, it) => s + it.amount, 0);
  const cashShort = cash.cashAvailable < pendingWithdrawals;

  // Planning: simulate three candidate orders and keep the one that finishes the most requests on time.
  // Ties go to the priority order, so the stated rules win unless another order does better.
  const candidates = [
    { strategy: 'priority', list: priorityOrder(items, cashShort) },
    { strategy: 'first-come', list: items.slice().sort((a, b) => a.deadline - b.deadline) },
    { strategy: 'shortest-first', list: items.slice().sort((a, b) => a.minutes - b.minutes || a.deadline - b.deadline) }
  ];
  const sims = candidates.map(c => ({ strategy: c.strategy, sim: simulate(c.list, cash.cashAvailable, nowMs) }));
  let best = sims[0];
  for (const s of sims) if (s.sim.onTime > best.sim.onTime) best = s;
  const plan = best.sim;

  // Order for the operator
  const order = [];
  plan.serve.forEach((row, i) => {
    const it = row.it;
    const slaStatus = it.minutesLeft <= 0 ? 'OVERDUE' : (row.onTime ? 'ON_TRACK' : 'AT_RISK');
    order.push({
      position: i + 1, id: it.r.id, customerName: it.r.customerName, serviceType: it.r.serviceType,
      kind: it.kind, minutes: it.minutes, etaMinutes: row.etaMinutes, status: i === 0 ? 'NEXT' : 'WAITING',
      projectedFinish: new Date(row.projectedFinish).toISOString(),
      deadline: new Date(it.deadline).toISOString(), minutesLeft: it.minutesLeft, slaStatus,
      urgent: it.urgent, stalled: it.stalled, amountMissing: it.amountMissing,
      reason: reasonFor(it, 'WAITING', cashShort)
    });
  });
  plan.blocked.forEach(it => {
    order.push({
      position: null, id: it.r.id, customerName: it.r.customerName, serviceType: it.r.serviceType,
      kind: it.kind, minutes: it.minutes, etaMinutes: null, status: 'BLOCKED_CASH', cashNeeded: it.amount,
      deadline: new Date(it.deadline).toISOString(), minutesLeft: it.minutesLeft,
      slaStatus: it.minutesLeft <= 0 ? 'OVERDUE_CASH' : 'WAITING_CASH', urgent: it.urgent,
      stalled: false, amountMissing: it.amountMissing, reason: reasonFor(it, 'BLOCKED_CASH', cashShort)
    });
  });

  const sla = { targetMinutes: SLA_MINUTES, urgentWithinMinutes: URGENT_MIN, onTrack: 0, atRisk: 0, overdue: 0, waitingCash: 0 };
  for (const o of order) {
    if (o.slaStatus === 'ON_TRACK') sla.onTrack++;
    else if (o.slaStatus === 'AT_RISK') sla.atRisk++;
    else if (o.slaStatus === 'WAITING_CASH') sla.waitingCash++;
    else sla.overdue++;
  }

  // Cash position
  const depositsWaiting = plan.serve.filter(row => row.it.kind === 'deposit').length;
  let cashStatus = 'OK';
  if (!cash.floatSet) cashStatus = 'NOT_SET';
  else if (cash.cashAvailable <= 0) cashStatus = 'EMPTY';
  else if (cash.cashAvailable < LOW_CASH) cashStatus = 'LOW';

  // Actions the operator should take, chosen from the situation
  const actions = [];
  if (cashStatus === 'NOT_SET') actions.push({ type: 'SET_FLOAT', text: "Enter today's opening float. Withdrawals cannot be paid until it is set." });
  if (plan.serve.length) {
    const first = plan.serve[0].it;
    actions.push({ type: 'SERVE_NEXT', requestId: first.r.id, text: `Serve ${first.r.customerName} next (${first.r.serviceType}).` });
  }
  for (const it of items) {
    if (it.minutesLeft <= 0 && !it.held) actions.push({ type: 'PRIORITISE_OVERDUE', requestId: it.r.id, text: `${it.r.customerName}'s request is past the 60-minute target. Serve it now.` });
    if (it.stalled) actions.push({ type: 'CHECK_STALLED', requestId: it.r.id, text: `${it.r.customerName}'s request has been in progress for ${Math.round(it.stalledMin)} min. Check it with the customer.` });
    if (it.amountMissing) actions.push({ type: 'REVIEW_AMOUNT', requestId: it.r.id, text: `${it.r.customerName}'s request has no valid amount. Check the form before serving.` });
    if (it.held && it.minutesLeft <= URGENT_MIN) actions.push({ type: 'NOTIFY_CUSTOMER', requestId: it.r.id, text: `${it.r.customerName}'s withdrawal is still waiting for cash and is close to the 60-minute target.` });
  }
  if (cashStatus === 'EMPTY' || cashStatus === 'LOW') {
    actions.push(depositsWaiting
      ? { type: 'PRIORITISE_DEPOSITS', text: `${depositsWaiting} deposit${depositsWaiting > 1 ? 's are' : ' is'} waiting. Serve ${depositsWaiting > 1 ? 'them' : 'it'} first to refill cash.` }
      : { type: 'REQUEST_DEPOSIT', text: 'No deposits are waiting. Invite customers with cash to deposit while the queue is short.' });
  }
  if (cashStatus === 'EMPTY') actions.push({ type: 'OFFER_NON_CASH', text: `Offer non-cash services now: ${NON_CASH_OFFER}.` });

  // Operator-readable summary
  const recs = [];
  if (cashStatus === 'NOT_SET') recs.push("Enter today's opening float first. Withdrawals cannot be paid until it is set.");
  if (cashStatus === 'EMPTY' || cashStatus === 'LOW') {
    recs.push(`Cash is ${cashStatus === 'EMPTY' ? 'empty' : 'low'} (${inr(cash.cashAvailable)} left). Take deposits now to refill it.`);
  }
  if (cashStatus === 'EMPTY') recs.push(`Offer non-cash services now: ${NON_CASH_OFFER}.`);
  if (plan.blocked.length) {
    recs.push(`${plan.blocked.length} withdrawal${plan.blocked.length > 1 ? 's need' : ' needs'} more cash than the kiosk has. ${plan.blocked.length > 1 ? 'They are' : 'It is'} set aside and moves up automatically when cash arrives.`);
  }
  if (sla.overdue) recs.push(`${sla.overdue} request${sla.overdue > 1 ? 's have' : ' has'} passed the ${SLA_MINUTES}-minute target. Serve ${sla.overdue > 1 ? 'them' : 'it'} first.`);
  if (sla.atRisk) recs.push(`${sla.atRisk} request${sla.atRisk > 1 ? 's are' : ' is'} at risk of missing the ${SLA_MINUTES}-minute target at the current pace.`);
  if (plan.serve.length >= BUSY_QUEUE) recs.push(`Busy: ${plan.serve.length} people are waiting, about ${plan.eta} min. Serve in the order shown below.`);
  else if (!plan.serve.length && !plan.blocked.length) recs.push('No one is waiting. Good time to take deposits or offer non-cash services.');
  if (!recs.length) recs.push('Queue and cash are under control. Serve in the order shown.');
  if (best.strategy !== 'priority') recs.push(`Plan: the ${best.strategy} order finishes more requests within ${SLA_MINUTES} minutes (${plan.onTime}), so the agent uses it.`);

  const accuracy = estimateAccuracy(db, csp, estimates, nowMs);

  return {
    goal: { targetMinutes: SLA_MINUTES, objective: 'Finish as many requests as possible within the target, keeping cash feasible.' },
    cash: { status: cashStatus, cashAvailable: cash.cashAvailable, depositsWaiting, lowThreshold: LOW_CASH },
    queue: { waiting: plan.serve.length, etaMinutes: plan.eta, blockedForCash: plan.blocked.length, heldForCash: held.length },
    sla,
    learning: { estimates, accuracy, minSamples: LEARN_MIN_SAMPLES, windowDays: LEARN_WINDOW_DAYS },
    plan: {
      chosen: best.strategy,
      onTimeProjected: plan.onTime,
      total: items.length,
      comparisons: sims.map(s => ({ strategy: s.strategy, onTimeProjected: s.sim.onTime, etaMinutes: s.sim.eta }))
    },
    actions,
    recommendations: recs,
    order,
    // What a customer joining the queue now sees (no personal details)
    public: { waiting: plan.serve.length, etaMinutes: plan.eta, heldForCash: held.length + plan.blocked.length }
  };
}

module.exports = { buildAdvisor, MINUTES, SLA_MINUTES, deadlineOf, learnEstimates, DEFAULT_MINUTES };
