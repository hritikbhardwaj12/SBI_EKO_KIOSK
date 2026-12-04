/**
 * Six Specialized AI Agents for SBI Eko Kiosk Management Platform
 * 
 * 1. CSP Locator Agent: Finds nearby CSPs and ranks based on service & status
 * 2. Cash Availability Agent: Retrieves reported cash, freshness, indicative viability
 * 3. Service Request Agent: Gathers preliminary KYC details and prepares human-in-loop requests
 * 4. Customer Feedback Agent: Analyzes ratings/reviews, categorizes complaints, detects recurring issues
 * 5. CSP Availability Management Agent: Handles operator status, outages, holidays, reminders
 * 6. Customer Assistance Agent: Answers SBI/Eko banking queries, document checklists, FAQs
 */

const { getDb, saveDb } = require('./db');
const { deadlineOf, SLA_MINUTES } = require('./advisor');

// Topics a customer can pick on the feedback form (also the categories the operator sees)
const FEEDBACK_TOPICS = ['SERVICE_QUALITY', 'OPERATOR_CONDUCT', 'CASH_SHORTAGE', 'AVAILABILITY_TIMING', 'TECHNICAL_CONNECTIVITY', 'GENERAL'];

// Agent 1: CSP Locator Agent
const cspLocatorAgent = {
  name: "CSP Locator Agent",
  id: "AGENT_1",
  async execute({ query, userLocation, serviceRequired, maxDistanceKm = 10 }) {
    const db = getDb();
    let csps = [...db.csps];

    if (serviceRequired) {
      csps = csps.filter(csp => 
        csp.services.some(s => s.toLowerCase().includes(serviceRequired.toLowerCase()))
      );
    }

    if (maxDistanceKm) {
      csps = csps.filter(csp => csp.distanceKm <= maxDistanceKm);
    }

    // Sort by operational status first (OPEN > TEMPORARILY_UNAVAILABLE > CLOSED), then distance, then rating
    csps.sort((a, b) => {
      const statusWeight = { OPEN: 0, TEMPORARILY_UNAVAILABLE: 1, CLOSED: 2 };
      if (statusWeight[a.status] !== statusWeight[b.status]) {
        return statusWeight[a.status] - statusWeight[b.status];
      }
      return a.distanceKm - b.distanceKm;
    });

    return {
      agent: this.name,
      agentId: this.id,
      action: "CSP_DISCOVERY",
      count: csps.length,
      recommendations: csps.map(csp => ({
        id: csp.id,
        name: csp.name,
        address: csp.address,
        distanceKm: csp.distanceKm,
        status: csp.status,
        statusReason: csp.statusReason || null,
        operatingHours: csp.operatingHours,
        phone: csp.phone,
        services: csp.services,
        rating: csp.rating
      })),
      summary: `Found ${csps.length} nearby SBI-Eko CSPs within ${maxDistanceKm}km.`
    };
  }
};

// Agent 2: Cash Availability Agent
const cashAvailabilityAgent = {
  name: "Cash Availability Agent",
  id: "AGENT_2",
  async execute({ cspIds, targetAmount = 0 }) {
    const db = getDb();
    const csps = db.csps.filter(c => !cspIds || cspIds.includes(c.id));

    const evaluated = csps.map(csp => {
      const lastUpdate = new Date(csp.cashLastUpdated);
      const minutesAgo = Math.round((Date.now() - lastUpdate.getTime()) / (1000 * 60));
      const isOutdated = minutesAgo > 90;
      const isSufficient = targetAmount > 0 ? (csp.cashAvailable >= targetAmount) : true;

      let guidance = "";
      if (csp.status !== 'OPEN') {
        guidance = "Kiosk is currently not open. Cash dispensing unavailable.";
      } else if (isOutdated) {
        guidance = `Last updated ${minutesAgo} mins ago. Please call ahead or verify with operator.`;
      } else if (!isSufficient) {
        guidance = `Reported cash (₹${csp.cashAvailable.toLocaleString('en-IN')}) is below your requested amount of ₹${targetAmount.toLocaleString('en-IN')}.`;
      } else {
        guidance = `Reported approximate cash is sufficient (~₹${csp.cashAvailable.toLocaleString('en-IN')}). Updated ${minutesAgo} mins ago.`;
      }

      return {
        cspId: csp.id,
        cspName: csp.name,
        reportedCash: csp.cashAvailable,
        currency: "INR",
        lastUpdatedMinutesAgo: minutesAgo,
        isOutdated,
        isSufficient,
        guidance,
        disclaimer: "Cash availability is indicative and subject to dynamic customer transactions."
      };
    });

    return {
      agent: this.name,
      agentId: this.id,
      targetAmount,
      evaluated,
      summary: `Evaluated cash availability across ${evaluated.length} CSPs.`
    };
  }
};

// Agent 3: Service Request Agent
const serviceRequestAgent = {
  name: "Service Request Agent",
  id: "AGENT_3",
  async execute({ customerName, customerPhone, serviceType, targetCspId, details }) {
    const db = getDb();
    const reqId = `REQ-${Math.floor(100 + Math.random() * 900)}`;

    const newRequest = {
      id: reqId,
      customerName: customerName || "Customer",
      customerPhone: customerPhone || "+91 XXXXXXXXXX",
      serviceType: serviceType || "General Banking Assistance",
      targetCspId: targetCspId || db.csps[0]?.id || "CSP-101",
      status: "PENDING_OPERATOR_VERIFICATION",
      createdAt: new Date().toISOString(),
      details: details || {},
      auditTrail: [
        {
          time: new Date().toISOString(),
          action: "Preliminary data collected & structured by Service Request Agent",
          actor: "AI_AGENT_3"
        }
      ]
    };

    db.serviceRequests.unshift(newRequest);
    saveDb(db);

    return {
      agent: this.name,
      agentId: this.id,
      action: "SERVICE_REQUEST_CREATED",
      request: newRequest,
      nextStep: "Forwarded to CSP operator for biometric verification & core banking processing. Human approval required.",
      summary: `Prepared preliminary service request ${reqId} for ${newRequest.serviceType}.`
    };
  }
};

// ----- Cash Availability Agent: holds withdrawals the kiosk cannot pay yet, releases them when cash returns -----
const HELD_STATUS = 'WAITING_FOR_CASH';
const OPEN_WITHDRAWAL_STATUSES = ['PENDING_OPERATOR_VERIFICATION', 'IN_PROGRESS'];
const isWithdrawal = r => /^cash withdrawal/i.test(r.serviceType || '');
const withdrawalAmount = r => Number((r.details && (r.details.total || r.details.amount)) || 0);

// Cash already promised to withdrawals waiting for the operator (excluding one request, if given)
function reservedWithdrawals(db, csp, excludeId) {
  return db.serviceRequests
    .filter(r => r.targetCspId === csp.id && r.id !== excludeId && isWithdrawal(r) && OPEN_WITHDRAWAL_STATUSES.includes(r.status))
    .reduce((s, r) => s + withdrawalAmount(r), 0);
}

// Writes a notice for one customer (customerId = their verified mobile)
function agentNotice(db, { customerId, cspId, type, title, message, requestId, options }) {
  db.notifications = db.notifications || [];
  db.notifications.unshift({
    id: `NOTIF-CASH-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    customerId, cspId, type, title, message, requestId: requestId || null, options: options || [],
    sender: 'AI Cash Agent', generatedBy: 'AGENT_2', time: new Date().toISOString()
  });
}

// Learned: cash coming in at this CSP over the last 2 hours of completed deposits, in rupees per minute
const PACE_WINDOW_MIN = 120;
function depositPace(db, csp, nowMs = Date.now()) {
  const since = nowMs - PACE_WINDOW_MIN * 60000;
  const deps = db.serviceRequests.filter(r =>
    r.targetCspId === csp.id && r.status === 'COMPLETED' && /^cash deposit/i.test(r.serviceType || '') &&
    Date.parse(r.completedAt || r.createdAt) >= since);
  const total = deps.reduce((s, r) => s + withdrawalAmount(r), 0);
  return { perMinute: total / PACE_WINDOW_MIN, deposits: deps.length };
}

// Estimate minutes until enough cash arrives for a shortfall, or null if the recent pace is unknown
function estimateCashMinutes(db, csp, shortfall, nowMs = Date.now()) {
  const pace = depositPace(db, csp, nowMs);
  if (!(shortfall > 0) || pace.deposits === 0 || pace.perMinute <= 0) return null;
  return Math.ceil(shortfall / pace.perMinute);
}

// A withdrawal was just submitted: hold it if the kiosk cannot pay it right now
function holdIfNoCash(db, r, csp, freeCash) {
  if (!isWithdrawal(r)) return false;
  const amt = withdrawalAmount(r);
  if (amt <= freeCash) return false;
  const eta = estimateCashMinutes(db, csp, amt - Math.max(0, freeCash));
  r.status = HELD_STATUS;
  r.cashEtaMinutes = eta;
  r.auditTrail = r.auditTrail || [];
  r.auditTrail.push({ time: new Date().toISOString(), action: 'Held by AI Cash Agent: kiosk cash is not enough right now', actor: 'AI_AGENT_2' });
  const when = eta
    ? `Based on today's recent deposits, cash may be back in about ${eta} minutes.`
    : `We cannot estimate when cash will be back yet.`;
  agentNotice(db, {
    customerId: r.details && r.details.customerId, cspId: csp.id, type: 'CASH_HELD',
    title: `Cash not available at ${csp.name}`,
    message: `Cash is not available at ${csp.name} right now, so your withdrawal request ${r.id} is saved. ${when} We will notify you here as soon as cash is available. You do not need to submit it again.`
  });
  return true;
}

// Distance between two CSPs, for suggesting an alternative
function kmBetween(a, b) {
  if (!a || !b) return Infinity;
  const R = 6371, toRad = d => d * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Alternative: the nearest other OPEN CSP that has enough free cash for this withdrawal right now
function alternativeFor(db, r, csp, freeCashFor) {
  const amt = withdrawalAmount(r);
  const here = csp.coordinates;
  const options = db.csps
    .filter(c => c.id !== csp.id && c.status === 'OPEN' && c.coordinates && freeCashFor(c) >= amt)
    .map(c => ({ csp: c, km: kmBetween(here, c.coordinates) }))
    .sort((a, b) => a.km - b.km);
  return options[0] || null;
}

// Cash changed: release held withdrawals as far as the free cash allows.
// Order: requests past the 60-minute target first, then the smallest withdrawal first (fits the most people).
function releaseHeld(db, csp, freeCash, nowMs = Date.now()) {
  let free = freeCash;
  const held = db.serviceRequests
    .filter(r => r.targetCspId === csp.id && r.status === HELD_STATUS)
    .sort((a, b) => {
      const oa = deadlineOf(a) <= nowMs ? 0 : 1, ob = deadlineOf(b) <= nowMs ? 0 : 1;
      return oa - ob || withdrawalAmount(a) - withdrawalAmount(b) || deadlineOf(a) - deadlineOf(b);
    });
  for (const r of held) {
    const amt = withdrawalAmount(r);
    if (amt > free) break; // the smallest remaining request does not fit, so none of the larger ones will
    free -= amt;
    r.status = 'PENDING_OPERATOR_VERIFICATION';
    r.auditTrail = r.auditTrail || [];
    r.auditTrail.push({ time: new Date().toISOString(), action: 'Released by AI Cash Agent: cash is available now', actor: 'AI_AGENT_2' });
    agentNotice(db, {
      customerId: r.details && r.details.customerId, cspId: csp.id, type: 'CASH_RELEASED',
      title: `Cash available at ${csp.name}`,
      message: `Cash is available at ${csp.name} now. Your withdrawal request ${r.id} is being processed by the CSP operator.`
    });
  }
}

// Once per request: tell the customer when a request passes the 60-minute target without being finished
// freeCashFor(csp) gives the cash a CSP can pay out now (supplied by the server)
function notifyOverdue(db, nowMs = Date.now(), freeCashFor = () => 0) {
  let changed = 0;
  for (const r of db.serviceRequests) {
    if (!['PENDING_OPERATOR_VERIFICATION', 'IN_PROGRESS', HELD_STATUS].includes(r.status) || r.slaNotified) continue;
    if (deadlineOf(r) > nowMs) continue;
    const csp = db.csps.find(c => c.id === r.targetCspId);
    const name = csp ? csp.name : r.targetCspId;
    const waitingCash = r.status === HELD_STATUS;
    r.slaNotified = true;
    r.auditTrail = r.auditTrail || [];
    r.auditTrail.push({ time: new Date(nowMs).toISOString(), action: `Passed the ${SLA_MINUTES}-minute target`, actor: 'AI_AGENT_2' });
    let message;
    if (waitingCash) {
      // Choose another approach: a nearby open CSP that can pay this withdrawal now
      const alt = csp ? alternativeFor(db, r, csp, freeCashFor) : null;
      message = `Your request ${r.id} at ${name} is still waiting for cash.` +
        (alt ? ` ${alt.csp.name} (about ${alt.km.toFixed(1)} km away) has enough cash right now, so you may prefer to visit there.` : '') +
        ` We will notify you here as soon as cash is available at ${name}. You do not need to submit it again.`;
      r.alternativeCspId = alt ? alt.csp.id : null;
    } else {
      message = `Your request ${r.id} at ${name} has passed ${SLA_MINUTES} minutes. The CSP operator has been alerted and it is being handled first. You do not need to submit it again.`;
    }
    agentNotice(db, {
      customerId: r.details && r.details.customerId, cspId: r.targetCspId, type: 'SLA_OVERDUE',
      title: 'Your request is taking longer than expected',
      message
    });
    changed++;
  }
  return changed;
}

// Agent 4: Customer Feedback Agent
const customerFeedbackAgent = {
  name: "Customer Feedback Agent",
  id: "AGENT_4",
  async execute({ cspId, customerName, rating, comment, serviceRating, behaviourRating, topic }) {
    const db = getDb();

    // If incoming feedback submission:
    if (rating !== undefined || serviceRating !== undefined || behaviourRating !== undefined || comment) {
      const svc = serviceRating !== undefined ? Number(serviceRating) : null;
      const beh = behaviourRating !== undefined ? Number(behaviourRating) : null;
      // Overall score: average of the two star ratings when the form sent both
      const overall = svc && beh ? Math.round((svc + beh) / 2) : (Number(rating) || 3);
      const lower = (comment || "").toLowerCase();
      let category = "GENERAL";
      let urgency = "LOW";

      if (lower.includes("cash") || lower.includes("money") || lower.includes("atm")) {
        category = "CASH_SHORTAGE";
        urgency = overall <= 2 ? "HIGH" : "MEDIUM";
      } else if (lower.includes("closed") || lower.includes("absent") || lower.includes("hours")) {
        category = "AVAILABILITY_TIMING";
        urgency = "HIGH";
      } else if (lower.includes("rude") || lower.includes("behavior") || lower.includes("charge") || lower.includes("extra")) {
        category = "OPERATOR_CONDUCT";
        urgency = "CRITICAL";
      } else if (lower.includes("network") || lower.includes("link") || lower.includes("server") || lower.includes("biometric")) {
        category = "TECHNICAL_CONNECTIVITY";
        urgency = "MEDIUM";
      }

      // The topic the customer picked on the form wins over the keyword guess
      if (topic && FEEDBACK_TOPICS.includes(topic)) category = topic;
      // Poor operator behaviour is always flagged for review
      if (beh !== null && beh <= 2 && urgency !== "CRITICAL") urgency = "HIGH";

      const fbId = `FB-${Date.now().toString(36).toUpperCase()}`;
      const newFeedback = {
        id: fbId,
        cspId: cspId || "CSP-101",
        customerName: customerName || "Anonymous Customer",
        rating: overall,
        serviceRating: svc,
        behaviourRating: beh,
        category,
        comment: comment || "Feedback submitted",
        urgency,
        createdAt: new Date().toISOString(),
        status: urgency === "CRITICAL" || urgency === "HIGH" ? "FLAGGED_FOR_REVIEW" : "RESOLVED"
      };

      db.feedbackList.unshift(newFeedback);
      saveDb(db);

      return {
        agent: this.name,
        agentId: this.id,
        action: "FEEDBACK_ANALYZED",
        feedback: newFeedback,
        escalationAlert: (urgency === "CRITICAL" || urgency === "HIGH") 
          ? `Urgent alert: Complaint categorized as ${category} (${urgency} priority) escalated to Eko Area Manager.` 
          : null,
        summary: `Analyzed customer feedback (${overall}★). Categorized as ${category}.`
      };
    }

    // Default: Aggregate analytics on feedback
    const feedbacks = db.feedbackList.filter(f => !cspId || f.cspId === cspId);
    const categoryCounts = {};
    feedbacks.forEach(f => {
      categoryCounts[f.category] = (categoryCounts[f.category] || 0) + 1;
    });

    const urgentItems = feedbacks.filter(f => f.urgency === 'HIGH' || f.urgency === 'CRITICAL');

    return {
      agent: this.name,
      agentId: this.id,
      action: "FEEDBACK_SUMMARY",
      totalFeedbacks: feedbacks.length,
      categoryCounts,
      urgentAlertsCount: urgentItems.length,
      urgentItems,
      summary: `Aggregated review analysis for ${feedbacks.length} feedbacks.`
    };
  }
};

// ----- Customer notices written from a kiosk's availability data -----
// Composed from the operator's entries (status, reason, holidays). Issues/notes stay internal.
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const prettyDate = d => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

function composeAvailabilityNotice(csp, prev) {
  const reason = (csp.statusReason || '').trim();
  const reasonText = reason ? ` Reason: ${reason}.` : '';
  const upcoming = (csp.holidays || []).filter(d => d >= todayIST()).slice(0, 5);
  const holidayText = upcoming.length ? ` Closed on ${upcoming.map(prettyDate).join(', ')}.` : '';
  const statusChanged = prev.status !== csp.status;

  if (csp.status === 'CLOSED') {
    return { title: `Closed: ${csp.name}`,
      message: `${csp.name} is closed right now.${reasonText}${holidayText} Please visit another nearby kiosk.` };
  }
  if (csp.status === 'TEMPORARILY_UNAVAILABLE') {
    return { title: `Temporarily closed: ${csp.name}`,
      message: `${csp.name} is temporarily closed.${reasonText} It is expected to reopen soon. Please check again later or visit a nearby kiosk.` };
  }
  // OPEN
  if (statusChanged) {
    return { title: `Open again: ${csp.name}`, message: `${csp.name} is open now.${holidayText}` };
  }
  if (upcoming.length) {
    return { title: `Holiday notice: ${csp.name}`, message: `${csp.name} will be closed on ${upcoming.map(prettyDate).join(', ')}.` };
  }
  return null;
}

// Replaces this kiosk's earlier availability notice so customers see only the latest one
function publishAvailabilityNotice(db, csp, prev) {
  const changed = prev.status !== csp.status || (prev.statusReason || '') !== (csp.statusReason || '') ||
    JSON.stringify(prev.holidays || []) !== JSON.stringify(csp.holidays || []);
  if (!changed) return null;
  const notice = composeAvailabilityNotice(csp, prev);
  db.notifications = (db.notifications || []).filter(n => !(n.type === 'AVAILABILITY' && n.cspId === csp.id));
  if (!notice) return null;
  const item = {
    id: 'NOTIF-AVL-' + Date.now(),
    cspId: csp.id,
    type: 'AVAILABILITY',
    title: notice.title,
    message: notice.message,
    sender: 'AI Availability Agent',
    generatedBy: 'AGENT_5',
    time: new Date().toISOString()
  };
  db.notifications.unshift(item);
  return item;
}

// Agent 5: CSP Availability Management Agent
const cspAvailabilityManagementAgent = {
  name: "CSP Availability Management Agent",
  id: "AGENT_5",
  async execute({ cspId, newStatus, reason, cashUpdate, operatorReminders = false }) {
    const db = getDb();
    const cspIndex = db.csps.findIndex(c => c.id === cspId);

    if (cspIndex === -1 && cspId) {
      return { error: `CSP ${cspId} not found.` };
    }

    // If updating status or cash:
    if (cspIndex !== -1 && (newStatus || cashUpdate !== undefined || reason !== undefined)) {
      const csp = db.csps[cspIndex];
      if (newStatus) csp.status = newStatus;
      if (reason !== undefined) csp.statusReason = reason;
      if (cashUpdate !== undefined) {
        csp.cashAvailable = Number(cashUpdate);
        csp.cashLastUpdated = new Date().toISOString();
        csp.cashUpdateStatus = csp.cashAvailable < 15000 ? "LOW" : "FRESH";
      }

      db.csps[cspIndex] = csp;
      saveDb(db);

      return {
        agent: this.name,
        agentId: this.id,
        action: "AVAILABILITY_UPDATED",
        cspId,
        updatedStatus: csp.status,
        updatedCash: csp.cashAvailable,
        reason: csp.statusReason,
        summary: `Updated operational status and cash telemetry for ${csp.name}. Synced to customer app.`
      };
    }

    // Reminders & Stale Information Scan
    const staleCsps = db.csps.filter(c => {
      const mins = Math.round((Date.now() - new Date(c.cashLastUpdated).getTime()) / (1000 * 60));
      return mins > 120 || c.status === "TEMPORARILY_UNAVAILABLE";
    });

    return {
      agent: this.name,
      agentId: this.id,
      action: "AVAILABILITY_AUDIT",
      staleCspsCount: staleCsps.length,
      staleCsps: staleCsps.map(c => ({
        id: c.id,
        name: c.name,
        status: c.status,
        lastUpdated: c.cashLastUpdated
      })),
      summary: `Availability audit completed. ${staleCsps.length} CSPs flagged for status confirmation.`
    };
  }
};

// Agent 6: Customer Assistance Agent
const customerAssistanceAgent = {
  name: "Customer Assistance Agent",
  id: "AGENT_6",
  async execute({ userMessage, language = "en" }) {
    const text = (userMessage || "").toLowerCase();

    // Knowledge Base responses for SBI & Eko Kiosk banking
    if (text.includes("document") || text.includes("account") || text.includes("khata") || text.includes("open")) {
      return {
        agent: this.name,
        agentId: this.id,
        topic: "ACCOUNT_OPENING_GUIDANCE",
        answer: "To open an SBI Savings or Jan Dhan (PMJDY) account at a CSP kiosk, you need: \n1. Aadhaar Card (for biometric e-KYC authentication) \n2. PAN Card or Form 60 \n3. 2 Passport-sized photographs \n4. Active mobile number for OTP and SMS alerts. \nInitial deposit can be as low as ₹0 for PMJDY accounts or ₹500 for regular savings.",
        suggestedNextAction: "PREPARE_SERVICE_REQUEST",
        serviceType: "New Account Opening (Savings/PMJDY)"
      };
    }

    if (text.includes("limit") || text.includes("how much") || text.includes("withdraw")) {
      return {
        agent: this.name,
        agentId: this.id,
        topic: "WITHDRAWAL_LIMITS",
        answer: "SBI AePS (Aadhaar Enabled Payment System) allows cash withdrawal up to ₹10,000 per transaction per day (subject to bank limits). Micro-ATM debit card withdrawals allow up to ₹10,000 to ₹20,000 per day depending on your card limits.",
        suggestedNextAction: "FIND_CASH_CSP"
      };
    }

    if (text.includes("charge") || text.includes("fee") || text.includes("commission")) {
      return {
        agent: this.name,
        agentId: this.id,
        topic: "CHARGES_AND_FEES",
        answer: "Basic services like Cash Deposit, Aadhaar Biometric Cash Withdrawal, and Account Opening under PMJDY are completely FREE of unauthorized extra fees. For domestic money transfer (DMT), nominal RBI-regulated transaction charges apply. If any CSP asks for extra commission, please file a complaint immediately.",
        suggestedNextAction: "SUBMIT_FEEDBACK"
      };
    }

    if (text.includes("timing") || text.includes("hour") || text.includes("sunday") || text.includes("open")) {
      return {
        agent: this.name,
        agentId: this.id,
        topic: "OPERATING_HOURS",
        answer: "Most Eko SBI CSP kiosks operate from 09:30 AM to 07:00 PM, Monday through Saturday. Sunday availability varies by operator. You can use our real-time CSP Locator to check live open/closed status.",
        suggestedNextAction: "LOCATE_CSP"
      };
    }

    return {
      agent: this.name,
      agentId: this.id,
      topic: "GENERAL_ASSISTANCE",
      answer: "I can help you locate nearby open SBI-Eko CSPs, verify live cash availability, prepare online forms for account opening or remittances, track your service requests, and lodge feedback or complaints.",
      suggestedNextAction: "ASSIST_MENU"
    };
  }
};

module.exports = {
  cspLocatorAgent,
  cashAvailabilityAgent,
  serviceRequestAgent,
  customerFeedbackAgent,
  FEEDBACK_TOPICS,
  publishAvailabilityNotice,
  HELD_STATUS,
  isWithdrawal,
  withdrawalAmount,
  reservedWithdrawals,
  holdIfNoCash,
  releaseHeld,
  notifyOverdue,
  kmBetween,
  depositPace,
  estimateCashMinutes,
  alternativeFor,
  cspAvailabilityManagementAgent,
  customerAssistanceAgent
};
