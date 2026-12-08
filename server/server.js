const http = require('http');
const url = require('url');
const fs = require('fs');
const path = require('path');

// Load local server/.env variables if not already present in process.env
(function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env) && val !== '') process.env[key] = val;
  }
})();

const { getDb, saveDb } = require('./db');
const { orchestrator } = require('./orchestrator');
const { buildAdvisor } = require('./advisor');
const { validateFields, autofillFor, historyCheck, usualAmountCheck, checkAgainstOwnHistory } = require('./form_assist');
const contingency = require('./contingency');
const { kmBetween } = require('./agents');
const locatorAgent = require('./locator/agent');
const zeroUi = require('./zero_ui');
const { JsonCspRepository } = require('./locator/repository');
const { cspStatus } = require('./locator/status');

const cspRepo = new JsonCspRepository(getDb);

// Locator dependencies: CSP list and a summary of customer ratings (ratings never change CSP status)
function locatorDeps() {
  return {
    csps: () => cspRepo.listAll(),
    feedbackSummary: id => cspRepo.getFeedbackSummary(id)
  };
}

// Simple per-address rate limit for the public locator endpoints: 30 requests per minute
const rateBuckets = new Map();
function rateOk(req) {
  const key = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const hits = (rateBuckets.get(key) || []).filter(t => now - t < 60000);
  if (hits.length >= 30) { rateBuckets.set(key, hits); return false; }
  hits.push(now);
  rateBuckets.set(key, hits);
  return true;
}
// The assistant has its own, looser limit. Customers at one kiosk share an IP, so a shared bucket would block them together.
const zeroRateBuckets = new Map();
function zeroRateOk(req) {
  const key = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const hits = (zeroRateBuckets.get(key) || []).filter(t => now - t < 60000);
  if (hits.length >= 120) { zeroRateBuckets.set(key, hits); return false; }
  hits.push(now);
  zeroRateBuckets.set(key, hits);
  return true;
}
const crypto = require('crypto');
const otpSvc = require('./sms_otp');
const {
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
  cspAvailabilityManagementAgent,
  customerAssistanceAgent
} = require('./agents');

const PORT = Number(process.env.PORT || 5000);

// Daily limits per bank account (India date), across all kiosks: withdrawals ₹30,000, deposits ₹50,000
const LIMITS = { withdrawal: 30000, deposit: 50000 };

// Bank account the request belongs to; falls back to the verified mobile if no account number was given
const accountKey = r => {
  const d = r.details || {};
  if (d.accountNo) return 'ACC:' + String(d.accountNo).replace(/\s/g, '');
  if (d.customerId) return 'MOB:' + d.customerId;
  return null;
};

// The verified mobile number a request was made from
const mobileKey = r => (r.details && r.details.customerId ? 'MOB:' + r.details.customerId : null);

// Amount already used today against this account or mobile for the same kind of service (rejected requests do not count)
function usedToday(db, kindRe, key, excludeId) {
  const today = istDate(Date.now());
  return db.serviceRequests
    .filter(r => r.id !== excludeId && kindRe.test(r.serviceType || '') && r.status !== 'REJECTED' &&
      istDate(r.createdAt) === today && (accountKey(r) === key || mobileKey(r) === key))
    .reduce((s, r) => s + Number((r.details && (r.details.total || r.details.amount)) || 0), 0);
}

// Returns a message if this request would take its account over the daily limit, otherwise null
function dailyLimitError(db, r, excludeId) {
  const isW = /^cash withdrawal/i.test(r.serviceType || '');
  const isD = /^cash deposit/i.test(r.serviceType || '');
  if (!isW && !isD) return null;
  const limit = isW ? LIMITS.withdrawal : LIMITS.deposit;
  const kindRe = isW ? /^cash withdrawal/i : /^cash deposit/i;
  const amt = Number((r.details && (r.details.total || r.details.amount)) || 0);
  const word = isW ? 'withdraw' : 'deposit';
  // Both the bank account and the mobile number have their own daily limit
  const checks = [];
  if (accountKey(r)) checks.push({ who: 'This bank account', key: accountKey(r) });
  if (mobileKey(r)) checks.push({ who: 'This mobile number', key: mobileKey(r) });
  for (const c of checks) {
    const used = usedToday(db, kindRe, c.key, excludeId);
    if (used + amt > limit) {
      const left = Math.max(0, limit - used);
      return `${c.who} can ${word} up to ₹${limit.toLocaleString('en-IN')} per day across all kiosks. ` +
        `Already used today: ₹${used.toLocaleString('en-IN')}. Left for today: ₹${left.toLocaleString('en-IN')}.`;
    }
  }
  return null;
}

// ---------- Customer feedback validation ----------
const isStars = v => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 5;
function validateFeedback(body) {
  const db = getDb();
  if (!body.cspId || !db.csps.some(c => c.id === body.cspId)) return 'Please choose a valid CSP.';
  if (!isStars(body.serviceRating)) return 'Service rating must be between 1 and 5 stars.';
  if (!isStars(body.behaviourRating)) return 'Operator behaviour rating must be between 1 and 5 stars.';
  if (body.topic && !FEEDBACK_TOPICS.includes(body.topic)) return 'Unknown feedback topic.';
  if (String(body.comment || '').length > 500) return 'Comment must be 500 characters or fewer.';
  return null;
}

// ---------- CSP dashboard helpers ----------
// India-time calendar date, YYYY-MM-DD
const istDate = d => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const amtOf = r => Number((r.details && (r.details.total || r.details.amount)) || 0);

// Opening float the operator entered for today (India date), or null if not entered yet today
function floatToday(csp) {
  const f = csp.openingFloat;
  return f && f.date === istDate(Date.now()) ? Number(f.amount) : null;
}

// Keeps the stored cash figure that the AI agents read in step with the float and today's transactions
function syncCash(db, csp) {
  const cash = cashOf(db, csp);
  csp.cashAvailable = cash.cashAvailable;
  csp.cashLastUpdated = new Date().toISOString();
  csp.cashUpdatedMinsAgo = 0;
  csp.cashUpdateStatus = cash.floatSet ? (cash.cashAvailable < 15000 ? 'LOW' : 'FRESH') : 'NOT_ENTERED';
  // Cash moved: release any withdrawals that were held for lack of cash
  releaseHeld(db, csp, cash.cashAvailable - reservedWithdrawals(db, csp));
}

// Cash available today = today's opening float + today's completed deposits - today's completed withdrawals
// Cash a CSP can still pay out: today's cash minus withdrawals already promised
function freeCashFor(db, csp) {
  return cashOf(db, csp).cashAvailable - reservedWithdrawals(db, csp);
}

function cashOf(db, csp) {
  const today = istDate(Date.now());
  // Counts requests the operator marked Completed today (older records without completedAt use createdAt)
  const done = db.serviceRequests.filter(r =>
    r.targetCspId === csp.id && r.status === 'COMPLETED' && istDate(r.completedAt || r.createdAt) === today);
  const sum = re => done.filter(r => re.test(r.serviceType || '')).reduce((s, r) => s + amtOf(r), 0);
  const deposits = sum(/^cash deposit/i);
  const withdrawals = sum(/^cash withdrawal/i);
  const float = floatToday(csp);
  const opening = float != null ? float : 0;
  return { opening, deposits, withdrawals, floatSet: float != null, cashAvailable: opening + deposits - withdrawals };
}

// CSP as customers see it: cash figure filled in, and closed today if it is on the holiday list
function effectiveCsp(db, c) {
  const out = Object.assign({}, c, { cashAvailable: cashOf(db, c).cashAvailable });
  if ((c.holidays || []).includes(istDate(Date.now()))) {
    out.status = 'CLOSED';
    out.statusReason = 'Closed for holiday today';
  }
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Transactions grouped by day (last 14), week (last 8, Monday start) or month (last 12)
function buckets(reqs, period) {
  const now = Date.now(), DAY = 86400000;
  const keyOf = t => {
    if (period === 'year') return istDate(t).slice(0, 7);
    const k = istDate(t);
    if (period === 'day') return k;
    const [y, m, d] = k.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
    return dt.toISOString().slice(0, 10);
  };
  const n = period === 'day' ? 14 : period === 'week' ? 8 : 12;
  const step = period === 'day' ? DAY : 7 * DAY;
  const keys = [];
  for (let i = n - 1; i >= 0; i--) {
    let k;
    if (period === 'year') {
      const dt = new Date(now); dt.setUTCDate(1); dt.setUTCMonth(dt.getUTCMonth() - i);
      k = istDate(dt).slice(0, 7);
    } else k = keyOf(now - i * step);
    if (!keys.includes(k)) keys.push(k);
  }
  const map = {};
  keys.forEach(k => { map[k] = { key: k, label: labelOf(k, period), count: 0, amount: 0 }; });
  reqs.filter(r => r.status !== 'REJECTED').forEach(r => {
    const b = map[keyOf(new Date(r.createdAt))];
    if (b) { b.count++; b.amount += amtOf(r); }
  });
  return keys.map(k => map[k]);
}
function labelOf(k, period) {
  if (period === 'year') return MONTHS[+k.slice(5, 7) - 1] + " '" + k.slice(2, 4);
  return k.slice(8) + '/' + k.slice(5, 7);
}

function buildSummary(db, csp) {
  const reqs = db.serviceRequests.filter(r => r.targetCspId === csp.id);
  const today = istDate(Date.now());
  return {
    csp: effectiveCsp(db, csp),
    cash: cashOf(db, csp),
    floatToday: floatToday(csp),
    todayCount: reqs.filter(r => istDate(r.createdAt) === today && r.status !== 'REJECTED').length,
    pendingCount: reqs.filter(r => r.status === 'PENDING_OPERATOR_VERIFICATION').length,
    buckets: { day: buckets(reqs, 'day'), week: buckets(reqs, 'week'), year: buckets(reqs, 'year') }
  };
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, data) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

// ---- Operator login ---------------------------------------------------------
// Each counter (CSP) has its own password, set on the host (server/.env locally, or the environment on Render):
//   OPERATOR_PASSWORDS={"GGN-CSP-01":"a long random password"}
// A login returns a token valid for 12 hours. Tokens are kept in memory,
// so a restart asks operators to log in again.
const operatorTokens = new Map(); // token -> { cspId, expires }
const OPERATOR_TTL_MS = 12 * 60 * 60 * 1000;

function operatorPasswords() {
  try { return JSON.parse(process.env.OPERATOR_PASSWORDS || '{}'); } catch (e) { return {}; }
}

function sameSecret(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function operatorLogin(cspId, password) {
  const passwords = operatorPasswords();
  if (!cspId || !Object.prototype.hasOwnProperty.call(passwords, cspId)) return null;
  if (!sameSecret(password, passwords[cspId])) return null;
  const token = crypto.randomBytes(32).toString('hex');
  operatorTokens.set(token, { cspId, expires: Date.now() + OPERATOR_TTL_MS });
  return token;
}

function operatorFrom(req) {
  const token = (req.headers['authorization'] || '').replace('Bearer ', '');
  const session = operatorTokens.get(token);
  if (!session) return null;
  if (session.expires < Date.now()) { operatorTokens.delete(token); return null; }
  return session;
}

// Access rules for operator routes. Returns { status, error } to refuse, or null to allow.
// Counter routes need the login for that counter. Global operator routes need any operator login.
// Customer routes (queue, feedback, their own requests, OTP, locator chat) are not listed here.
function operatorGate(req, pathname, query, method) {
  const op = operatorFrom(req);
  const notLoggedIn = { status: 401, error: 'Operator login required.' };
  const needCounter = cspId => {
    if (!op) return notLoggedIn;
    if (op.cspId !== cspId) return { status: 403, error: 'This login is for a different counter.' };
    return null;
  };
  const needAny = () => (op ? null : notLoggedIn);

  if (method === 'GET' && pathname === '/api/service-requests') {
    if (!op) return notLoggedIn;
    if (!query.cspId) return { status: 400, error: 'Choose a counter (cspId) to see its requests.' };
    return needCounter(query.cspId);
  }

  const reqMatch = pathname.match(/^\/api\/service-requests\/([^\/]+)\/(status|history-check)$/);
  if (reqMatch) {
    if (!op) return notLoggedIn;
    const item = getDb().serviceRequests.find(r => r.id === reqMatch[1]);
    if (!item) return { status: 404, error: 'Request not found' };
    return needCounter(item.targetCspId);
  }

  const cspMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/(summary|availability|opening-float|heartbeat)$/);
  if (cspMatch) return needCounter(cspMatch[1]);

  const cspUpdate = pathname.match(/^\/api\/csps\/([^\/]+)$/);
  if (method === 'PATCH' && cspUpdate) return needCounter(cspUpdate[1]);

  const globalRoutes = [
    ['GET', '/api/audit-logs'],
    ['GET', '/api/agents/feedback'],
    ['GET', '/api/agents/csp-availability/audit'],
    ['POST', '/api/agents/csp-availability'],
    ['POST', '/api/notifications'],
    ['GET', '/api/locator/feedback'],
  ];
  if (globalRoutes.some(([m, p]) => m === method && p === pathname)) return needAny();
  if (method === 'POST' && /^\/api\/locator\/feedback\/[^\/]+\/review$/.test(pathname)) return needAny();
  if (method === 'GET' && pathname === '/api/helpdesk/alerts') return needAny();
  if (method === 'POST' && /^\/api\/helpdesk\/alerts\/[^\/]+\/handled$/.test(pathname)) return needAny();

  return null;
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.query;

  try {
    // Operator login and logout
    if (req.method === 'POST' && pathname === '/api/operator/login') {
      if (!rateOk(req)) return sendJson(res, 429, { error: 'Too many attempts. Please wait a minute and try again.' });
      const body = await parseJsonBody(req);
      const token = operatorLogin(String(body.cspId || ''), String(body.password || ''));
      if (!token) return sendJson(res, 401, { error: 'Wrong counter ID or password.' });
      return sendJson(res, 200, { token, cspId: String(body.cspId), expiresInHours: 12 });
    }
    if (req.method === 'POST' && pathname === '/api/operator/logout') {
      operatorTokens.delete((req.headers['authorization'] || '').replace('Bearer ', ''));
      return sendJson(res, 200, { ok: true });
    }

    // Every operator route is checked here, before its handler runs
    const denied = operatorGate(req, pathname, query, req.method);
    if (denied) return sendJson(res, denied.status, { error: denied.error });

    // 0. Mobile OTP login
    if (req.method === 'GET' && pathname === '/api/auth/config') {
      return sendJson(res, 200, { otpMode: otpSvc.MODE });
    }
    if (req.method === 'POST' && pathname === '/api/auth/otp/send') {
      const body = await parseJsonBody(req);
      const r = await otpSvc.requestOtp(String(body.mobile || '').replace(/\D/g, '').slice(-10));
      if (!r.ok) return sendJson(res, r.status, { error: r.error });
      // When in mock mode (no live SMS provider configured), return the generated random 6-digit OTP so the page can auto-fill it
      const showTest = otpSvc.MODE === 'mock' && r.devOtp !== undefined;
      // Demo mode (MOCK_OTP_ENABLED=true, refused on hosted servers) tells the page to fill the fixed demo code
      if (r.demo) return sendJson(res, 200, { sent: true, demo: true });
      return sendJson(res, 200, showTest ? { sent: true, devOtp: r.devOtp } : { sent: true });
    }
    if (req.method === 'POST' && pathname === '/api/auth/otp/verify') {
      const body = await parseJsonBody(req);
      const mobile = String(body.mobile || '').replace(/\D/g, '').slice(-10);
      const r = otpSvc.checkOtp(mobile, body.otp);
      if (!r.ok) return sendJson(res, 401, { error: r.error });
      const db = getDb();
      db.sessions = db.sessions || [];
      const token = crypto.randomBytes(24).toString('hex');
      db.sessions.push({ token, mobile, userId: null, createdAt: new Date().toISOString() });
      saveDb(db);
      const existing = (db.users || []).find(u => u.mobile === mobile);
      return sendJson(res, 200, { token, mobile, user: null, returning: !!existing });
    }

    // 1. Health check
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: "OK",
        platform: "SBI Eko Kiosk AI Management Platform",
        architecture: "6 AI Agents + Central Orchestrator",
        version: "1.0.0"
      });
    }

    // 2. Central AI Orchestrator Chat / Query Pipeline
    if (req.method === 'POST' && pathname === '/api/orchestrator/chat') {
      const body = await parseJsonBody(req);
      if (!body.message) {
        return sendJson(res, 400, { error: "Field 'message' is required." });
      }
      const result = await orchestrator.processUserMessage({
        message: body.message,
        userLocation: body.userLocation,
        context: body.context || {}
      });
      return sendJson(res, 200, result);
    }

    // 3. Agent 1: CSP Locator
    if (req.method === 'GET' && pathname === '/api/agents/csp-locator') {
      const result = await cspLocatorAgent.execute({
        query: query.query,
        serviceRequired: query.service,
        maxDistanceKm: query.maxDistance ? parseFloat(query.maxDistance) : 10
      });
      return sendJson(res, 200, result);
    }

    // 4. Agent 2: Cash Availability
    if (req.method === 'GET' && pathname === '/api/agents/cash-availability') {
      const ids = query.cspIds ? query.cspIds.split(',') : null;
      const targetAmount = query.amount ? parseInt(query.amount, 10) : 0;
      const result = await cashAvailabilityAgent.execute({
        cspIds: ids,
        targetAmount
      });
      return sendJson(res, 200, result);
    }

    // 5. Agent 3: Service Request Agent
    if (req.method === 'POST' && pathname === '/api/agents/service-request') {
      const body = await parseJsonBody(req);
      const bearer = (req.headers['authorization'] || '').replace('Bearer ', '');
      const sess = (getDb().sessions || []).find(x => x.token === bearer && x.mobile);
      if (!sess) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });
      body.customerName = String(body.customerName || '').trim() || 'Customer';
      body.customerPhone = '+91 ' + sess.mobile.slice(0, 5) + ' ' + sess.mobile.slice(5);
      body.details = Object.assign({}, body.details, { mobileVerified: true, customerId: sess.mobile });
      const dayErr = dailyLimitError(getDb(), { serviceType: body.serviceType, details: body.details }, null);
      if (dayErr) return sendJson(res, 400, { error: dayErr });
      const result = await serviceRequestAgent.execute(body);
      // The AI Cash Agent checks the kiosk can pay a withdrawal; if not, the request is held and the customer told
      const dbNew = getDb();
      const stored = dbNew.serviceRequests.find(r => r.id === result.request.id);
      const heldCsp = stored && dbNew.csps.find(c => c.id === stored.targetCspId);
      if (heldCsp) {
        const free = cashOf(dbNew, heldCsp).cashAvailable - reservedWithdrawals(dbNew, heldCsp, stored.id);
        if (holdIfNoCash(dbNew, stored, heldCsp, free)) {
          saveDb(dbNew);
          result.request = stored;
          result.cashHeld = true;
          result.summary = `Withdrawal ${stored.id} is held until ${heldCsp.name} has cash. The customer will be notified.`;
        }
      }
      return sendJson(res, 200, result);
    }

    // AI Form Assistant (advisory only: nothing here blocks a request or changes its status)
    // 6a. Customer: check fields as they are typed. Returns only issues about the input, never stored data.
    if (req.method === 'POST' && pathname === '/api/form-assist/check') {
      const body = await parseJsonBody(req);
      const details = body.details && typeof body.details === 'object' ? body.details : {};
      const issues = validateFields(String(body.serviceType || ''), details, String(body.customerName || '').slice(0, 80));
      // Learned check: only for a verified customer, against their own history
      const bearerK = (req.headers['authorization'] || '').replace('Bearer ', '');
      const sessK = (getDb().sessions || []).find(x => x.token === bearerK && x.mobile);
      if (sessK) {
        const dbK = getDb();
        const typedAcc = details.accountNo || details.debitAccount || '';
        issues.push(...checkAgainstOwnHistory(dbK, sessK.mobile, String(body.serviceType || ''),
          { name: String(body.customerName || '').trim(), accountNo: typedAcc }));
        const usual = usualAmountCheck(dbK, sessK.mobile, String(body.serviceType || ''), Number(details.amount || details.total || 0));
        if (usual) issues.push(usual);
      }
      return sendJson(res, 200, { issues, ok: !issues.some(i => i.severity === 'error') });
    }
    // 6b. Customer: fill the form from their own last request of the same kind
    if (req.method === 'GET' && pathname === '/api/form-assist/autofill') {
      const bearerF = (req.headers['authorization'] || '').replace('Bearer ', '');
      const sessF = (getDb().sessions || []).find(x => x.token === bearerF && x.mobile);
      if (!sessF) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });
      return sendJson(res, 200, autofillFor(getDb(), sessF.mobile, String(query.serviceType || '')));
    }
    // 6c. Operator: compare a request with earlier transactions on the same account and mobile
    const histCheckMatch = pathname.match(/^\/api\/service-requests\/([^\/]+)\/history-check$/);
    if (req.method === 'GET' && histCheckMatch) {
      const dbC = getDb();
      const reqC = dbC.serviceRequests.find(r => r.id === histCheckMatch[1]);
      if (!reqC) return sendJson(res, 404, { error: 'Request not found' });
      return sendJson(res, 200, historyCheck(dbC, reqC));
    }

    // Operator heartbeat: the operator page pings every minute, so 'not online' can be measured
    const hbMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/heartbeat$/);
    if (req.method === 'POST' && hbMatch) {
      const dbB = getDb();
      const cspB = dbB.csps.find(c => c.id === hbMatch[1]);
      if (!cspB) return sendJson(res, 404, { error: 'CSP not found' });
      cspB.lastSeenAt = new Date().toISOString();
      saveDb(dbB);
      return sendJson(res, 200, { ok: true, lastSeenAt: cspB.lastSeenAt });
    }

    // Customer's choice when a CSP closes: MOVE (with cspId), WAIT or CANCEL. Only the request's own customer can choose.
    const chooseMatch = pathname.match(/^\/api\/contingency\/([^\/]+)\/choose$/);
    if (req.method === 'POST' && chooseMatch) {
      const bearerC = (req.headers['authorization'] || '').replace('Bearer ', '');
      const dbC2 = getDb();
      const sessC2 = (dbC2.sessions || []).find(x => x.token === bearerC && x.mobile);
      if (!sessC2) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });
      const bodyC = await parseJsonBody(req);
      const reqC2 = dbC2.serviceRequests.find(r => r.id === chooseMatch[1]);
      if (!reqC2 || !reqC2.details || reqC2.details.customerId !== sessC2.mobile) return sendJson(res, 404, { error: 'Request not found' });
      const out = contingency.applyChoice(dbC2, reqC2, String(bodyC.choice || '').toUpperCase(), bodyC.cspId ? String(bodyC.cspId) : null,
        c => freeCashFor(dbC2, c), Date.now(), closureNotify, holdIfNoCash);
      if (!out.ok) return sendJson(res, out.status || 400, { error: out.error });
      saveDb(dbC2);
      return sendJson(res, 200, { message: 'Your choice is saved.', request: reqC2 });
    }

    // 6. Agent 4: Customer Feedback Agent
    if (req.method === 'POST' && pathname === '/api/agents/feedback') {
      const body = await parseJsonBody(req);
      const problem = validateFeedback(body);
      if (problem) return sendJson(res, 400, { error: problem });
      body.customerName = String(body.customerName || '').trim().slice(0, 60) || 'Anonymous Customer';
      const result = await customerFeedbackAgent.execute(body);
      return sendJson(res, 200, result);
    }
    if (req.method === 'GET' && pathname === '/api/agents/feedback') {
      const result = await customerFeedbackAgent.execute({ cspId: query.cspId });
      return sendJson(res, 200, result);
    }

    // 7. Agent 5: CSP Availability Management Agent
    if (req.method === 'POST' && pathname === '/api/agents/csp-availability') {
      const body = await parseJsonBody(req);
      const result = await cspAvailabilityManagementAgent.execute(body);
      return sendJson(res, 200, result);
    }
    if (req.method === 'GET' && pathname === '/api/agents/csp-availability/audit') {
      const result = await cspAvailabilityManagementAgent.execute({});
      return sendJson(res, 200, result);
    }

    // 8. Agent 6: Customer Assistance Agent
    if (req.method === 'POST' && pathname === '/api/agents/customer-assistance') {
      const body = await parseJsonBody(req);
      const result = await customerAssistanceAgent.execute({ userMessage: body.message });
      return sendJson(res, 200, result);
    }

    // Zero UI: the customer's spoken or typed request becomes an intent and slots.
    // The browser opens the existing screens. Nothing is submitted here.
    if (req.method === 'POST' && pathname === '/api/zero-ui/interpret') {
      if (!zeroRateOk(req)) return sendJson(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });
      const body = await parseJsonBody(req);
      const message = typeof body.message === 'string' ? body.message : '';
      if (!message.trim()) return sendJson(res, 400, { error: "Field 'message' is required." });
      const out = await zeroUi.interpret({ message, lang: body.lang });
      if (out.intent === 'HELP_QUESTION') {
        const help = await customerAssistanceAgent.execute({ userMessage: zeroUi.clean(message) });
        out.answer = help.answer || null;
      }
      // Log the outcome only, never the words the customer said
      console.log(JSON.stringify({ event: 'zero_ui_turn', intent: out.intent, source: out.source }));
      return sendJson(res, 200, out);
    }

    // 9. CSP Database records
    if (req.method === 'GET' && pathname === '/api/csps') {
      const db = getDb();
      return sendJson(res, 200, db.csps.map(c => effectiveCsp(db, c)));
    }

    // 9-update. Direct CSP status & availability update
    const cspUpdateMatch = pathname.match(/^\/api\/csps\/([^\/]+)$/);
    if (req.method === 'PATCH' && cspUpdateMatch) {
      const cspId = cspUpdateMatch[1];
      const body = await parseJsonBody(req);
      const db = getDb();
      const csp = db.csps.find(c => c.id === cspId);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      if (body.status) csp.status = body.status;
      if (body.statusReason !== undefined) csp.statusReason = body.statusReason;
      if (body.cashAvailable !== undefined) {
        csp.cashAvailable = body.cashAvailable;
        csp.cashLastUpdated = new Date().toISOString();
        csp.cashUpdatedMinsAgo = 0;
      }
      if (body.operatingHours) csp.operatingHours = body.operatingHours;
      if (body.issuesReported && Array.isArray(body.issuesReported)) {
        csp.issuesReported = body.issuesReported;
      }
      db.auditLogs = db.auditLogs || [];
      db.auditLogs.unshift({
        id: "AUDIT-" + Date.now(),
        agent: "CSP_OPERATOR_HUMAN",
        action: `CSP ${cspId} updated status to ${csp.status}`,
        timestamp: new Date().toISOString(),
        details: body
      });
      saveDb(db);
      return sendJson(res, 200, { message: 'CSP updated successfully', csp });
    }

    // 9a. Exact driving distances from Google (needs GOOGLE_MAPS_KEY env var; key stays on the server)
    if (req.method === 'GET' && pathname === '/api/distances') {
      const key = process.env.GOOGLE_MAPS_KEY;
      if (!key) return sendJson(res, 501, { error: 'GOOGLE_MAPS_KEY not set' });
      const lat = parseFloat(query.lat), lng = parseFloat(query.lng);
      if (isNaN(lat) || isNaN(lng)) return sendJson(res, 400, { error: 'lat and lng required' });
      const list = getDb().csps;
      const dest = list.map(c => c.coordinates.lat + ',' + c.coordinates.lng).join('|');
      const gUrl = 'https://maps.googleapis.com/maps/api/distancematrix/json?origins=' + lat + ',' + lng +
        '&destinations=' + encodeURIComponent(dest) + '&mode=driving&key=' + key;
      const g = await (await fetch(gUrl)).json();
      if (g.status !== 'OK') return sendJson(res, 502, { error: 'Google error: ' + g.status });
      const out = {};
      g.rows[0].elements.forEach((e, i) => { if (e.status === 'OK') out[list[i].id] = e.distance.value / 1000; });
      return sendJson(res, 200, out);
    }

    // 9c. CSP dashboard: summary numbers and charts (operator)
    const summaryMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/summary$/);
    if (req.method === 'GET' && summaryMatch) {
      const db = getDb();
      const csp = db.csps.find(c => c.id === summaryMatch[1]);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      syncCash(db, csp);
      const out = buildSummary(db, csp);
      saveDb(db);   // keeps cashAvailable on the CSP record up to date for the customer app
      return sendJson(res, 200, out);
    }

    // 9d. CSP availability: status, reason, holidays, issues (operator)
    const availMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/availability$/);
    if (req.method === 'PATCH' && availMatch) {
      const body = await parseJsonBody(req);
      const db = getDb();
      const csp = db.csps.find(c => c.id === availMatch[1]);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      const prevAvail = { status: csp.status, statusReason: csp.statusReason, holidays: [...(csp.holidays || [])] };
      if (body.status !== undefined) {
        if (!['OPEN', 'TEMPORARILY_UNAVAILABLE', 'CLOSED'].includes(body.status)) return sendJson(res, 400, { error: 'Invalid status' });
        csp.status = body.status;
      }
      if (body.statusReason !== undefined) csp.statusReason = String(body.statusReason || '').slice(0, 200) || null;
      if (Array.isArray(body.holidays)) csp.holidays = [...new Set(body.holidays.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
      if (Array.isArray(body.issues)) csp.issuesReported = body.issues.map(s => String(s).slice(0, 200)).filter(Boolean).slice(0, 20);
      const notice = publishAvailabilityNotice(db, csp, prevAvail);
      saveDb(db);
      return sendJson(res, 200, { message: 'Availability updated', csp: effectiveCsp(db, csp), notice });
    }

    // 9b. A customer's own history (customer ID = their verified mobile number)
    if (req.method === 'GET' && pathname === '/api/my-requests') {
      const bearerH = (req.headers['authorization'] || '').replace('Bearer ', '');
      const dbH = getDb();
      const sessH = (dbH.sessions || []).find(x => x.token === bearerH && x.mobile);
      if (!sessH) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });
      const mine = dbH.serviceRequests.filter(r => r.details && r.details.customerId === sessH.mobile);
      return sendJson(res, 200, mine);
    }

    // 9c. A customer withdraws their own request. It closes the same way as a cancel after closure
    // (status REJECTED + cancelledByCustomer), so the operator queue, held-cash list and contingency logic all ignore it.
    const withdrawMatch = pathname.match(/^\/api\/my-requests\/([^\/]+)\/withdraw$/);
    if (req.method === 'POST' && withdrawMatch) {
      const bearerW = (req.headers['authorization'] || '').replace('Bearer ', '');
      const dbW = getDb();
      const sessW = (dbW.sessions || []).find(x => x.token === bearerW && x.mobile);
      if (!sessW) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });
      const reqW = dbW.serviceRequests.find(r => r.id === withdrawMatch[1] && r.details && r.details.customerId === sessW.mobile);
      if (!reqW) return sendJson(res, 404, { error: 'Request not found', code: 'NOT_FOUND' });
      if (['COMPLETED', 'REJECTED'].includes(reqW.status)) {
        return sendJson(res, 409, { error: 'This request is already finished and cannot be withdrawn.', code: 'ALREADY_FINISHED' });
      }
      if (reqW.status === 'IN_PROGRESS') {
        return sendJson(res, 409, { error: 'The operator has already started this request.', code: 'ALREADY_STARTED' });
      }
      const WITHDRAWABLE = ['PENDING_OPERATOR_VERIFICATION', 'WAITING_FOR_CASH', 'RETURNED_TO_CUSTOMER'];
      if (!WITHDRAWABLE.includes(reqW.status)) {
        return sendJson(res, 409, { error: 'This request can no longer be withdrawn.', code: 'NOT_WITHDRAWABLE' });
      }
      const nowW = new Date().toISOString();
      const contW = reqW.contingency;
      if (contW && (contW.state === 'OFFERED' || contW.state === 'WAITING')) {
        contW.state = 'CANCELLED'; contW.chosen = 'CANCEL'; contW.chosenAt = nowW;
      }
      reqW.status = 'REJECTED';
      reqW.cancelledByCustomer = true;
      reqW.withdrawnAt = nowW;
      reqW.auditTrail = reqW.auditTrail || [];
      reqW.auditTrail.push({ time: nowW, action: 'Withdrawn by the customer', actor: 'CUSTOMER' });
      saveDb(dbW);
      return sendJson(res, 200, { message: 'Your request has been withdrawn.', request: reqW });
    }

    // 10. Service Requests List & Operator Approval
    if (req.method === 'GET' && pathname === '/api/service-requests') {
      const db = getDb();
      let requests = db.serviceRequests;
      if (query.cspId) {
        requests = requests.filter(r => r.targetCspId === query.cspId);
      }
      return sendJson(res, 200, requests);
    }

    const reqStatusMatch = pathname.match(/^\/api\/service-requests\/([^\/]+)\/status$/);
    if (req.method === 'PATCH' && reqStatusMatch) {
      const reqId = reqStatusMatch[1];
      const body = await parseJsonBody(req);
      const db = getDb();
      const reqItem = db.serviceRequests.find(r => r.id === reqId);
      if (!reqItem) return sendJson(res, 404, { error: "Request not found" });
      // No transaction can be handled until the operator has entered today's opening float
      const reqCsp = db.csps.find(c => c.id === reqItem.targetCspId);
      if (!reqCsp || floatToday(reqCsp) == null) {
        return sendJson(res, 409, { error: "Enter today's opening float before handling transactions." });
      }

      // A withdrawal can only be completed if the kiosk physically has the cash for it
      if (body.status === 'COMPLETED' && reqItem.status !== 'COMPLETED') {
        if (reqItem.status === HELD_STATUS) {
          return sendJson(res, 409, { error: 'This withdrawal is waiting for cash. It can be completed once cash is available.' });
        }
        if (isWithdrawal(reqItem)) {
          const have = cashOf(db, reqCsp).cashAvailable;
          const need = withdrawalAmount(reqItem);
          if (need > have) {
            return sendJson(res, 409, { error: `Not enough cash in the CSP. Cash available is ₹${have.toLocaleString('en-IN')}, withdrawal is ₹${need.toLocaleString('en-IN')}.` });
          }
        }
      }

      if (body.status) reqItem.status = body.status;
      // Service times: the operator's "Start serving" records when work began; completing it records how long it took
      if (body.status === 'IN_PROGRESS' && !reqItem.startedAt) reqItem.startedAt = new Date().toISOString();
      if (body.status === 'COMPLETED') {
        reqItem.completedAt = new Date().toISOString();
        const mins = reqItem.startedAt ? (Date.parse(reqItem.completedAt) - Date.parse(reqItem.startedAt)) / 60000 : null;
        reqItem.serviceMinutes = mins != null && Number.isFinite(mins) ? Math.round(mins * 10) / 10 : null;
      } else if (body.status) delete reqItem.completedAt;
      if (body.operatorNotes) reqItem.operatorNotes = body.operatorNotes;
      reqItem.auditTrail.push({
        time: new Date().toISOString(),
        action: `Status marked ${body.status} by Human Operator`,
        actor: "CSP_OPERATOR_HUMAN"
      });
      syncCash(db, reqCsp);
      saveDb(db);
      return sendJson(res, 200, { message: "Updated successfully", request: reqItem });
    }

    // 10b. Operator enters today's opening float (required before any transaction)
    const floatMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/opening-float$/);
    if (req.method === 'POST' && floatMatch) {
      const body = await parseJsonBody(req);
      const db = getDb();
      const csp = db.csps.find(c => c.id === floatMatch[1]);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      const amount = Number(body.amount);
      if (body.amount === '' || body.amount === null || body.amount === undefined || !Number.isFinite(amount) || amount < 10000 || amount > 100000) {
        return sendJson(res, 400, { error: 'Opening float must be between ₹10,000 and ₹1,00,000.' });
      }
      // One-time entry per day: once saved for today it cannot be changed
      if (csp.openingFloat && csp.openingFloat.date === istDate(Date.now())) {
        return sendJson(res, 409, { error: `Today's opening float is already saved as ₹${Number(csp.openingFloat.amount).toLocaleString('en-IN')}.` });
      }
      // The float cannot leave the kiosk with negative cash: it must cover today's withdrawals beyond deposits
      const cur = cashOf(db, csp);
      const needed = cur.withdrawals - cur.deposits;
      if (Math.round(amount) < needed) {
        return sendJson(res, 400, { error: `Opening float must be at least ₹${needed.toLocaleString('en-IN')}: today's completed withdrawals exceed deposits by that amount.` });
      }
      const today = istDate(Date.now());
      csp.openingFloat = { amount: Math.round(amount), date: today, setAt: new Date().toISOString() };
      syncCash(db, csp);
      db.auditLogs = db.auditLogs || [];
      db.auditLogs.unshift({
        id: "AUDIT-" + Date.now(),
        agent: "CSP_OPERATOR_HUMAN",
        action: `CSP ${csp.id} set opening float to ₹${csp.openingFloat.amount} for ${today}`,
        timestamp: new Date().toISOString(),
        details: { amount: csp.openingFloat.amount, date: today }
      });
      saveDb(db);
      return sendJson(res, 200, { message: 'Opening float saved', floatToday: csp.openingFloat.amount, summary: buildSummary(db, csp) });
    }

    // 10c. Customer edits a slip that was sent back by the operator
    const detailsMatch = pathname.match(/^\/api\/service-requests\/([^\/]+)\/details$/);
    if (req.method === 'PATCH' && detailsMatch) {
      const bearerD = (req.headers['authorization'] || '').replace('Bearer ', '');
      const db = getDb();
      const sessD = (db.sessions || []).find(x => x.token === bearerD && x.mobile);
      if (!sessD) return sendJson(res, 401, { error: 'Please verify your mobile number with OTP first.' });

      const body = await parseJsonBody(req);
      const reqItem = db.serviceRequests.find(r => r.id === detailsMatch[1]);
      if (!reqItem) return sendJson(res, 404, { error: 'Request not found' });
      if (!reqItem.details || reqItem.details.customerId !== sessD.mobile) {
        return sendJson(res, 403, { error: 'You can only edit your own slips.' });
      }
      if (reqItem.status !== 'RETURNED_TO_CUSTOMER') {
        return sendJson(res, 409, { error: 'Only slips sent back by the operator can be edited.' });
      }

      const DENOMS = [5, 10, 20, 50, 100, 200, 500];
      const PROTECTED = ['customerId', 'mobileVerified', 'total'];
      const incoming = body.details && typeof body.details === 'object' ? body.details : {};
      const updated = Object.assign({}, reqItem.details);
      const changed = [];
      const bad = msg => sendJson(res, 400, { error: msg });

      for (const [k, v] of Object.entries(incoming)) {
        if (PROTECTED.includes(k)) continue;
        if (k === 'notes' && v && typeof v === 'object') {
          const notes = {};
          for (const dn of DENOMS) {
            const c = Number(v[dn] || 0);
            if (!Number.isInteger(c) || c < 0 || c > 100000) return bad('Note counts must be whole numbers from 0 to 100000.');
            notes[dn] = c;
          }
          updated.notes = notes;
          changed.push('notes');
        } else if (k === 'coins') {
          const c = Number(v || 0);
          if (!Number.isFinite(c) || c < 0 || c > 10000000) return bad('Coins amount is invalid.');
          updated.coins = c;
          changed.push('coins');
        } else if (typeof v === 'number') {
          if (!Number.isFinite(v) || v < 0 || v > 10000000) return bad(`${k} must be between 0 and 1,00,00,000.`);
          updated[k] = v;
          changed.push(k);
        } else if (typeof v === 'boolean') {
          updated[k] = v;
          changed.push(k);
        } else if (typeof v === 'string') {
          updated[k] = v.trim().slice(0, 300);
          changed.push(k);
        }
      }
      // Totals are always recalculated by the server, never trusted from the browser
      if (updated.notes && typeof updated.notes === 'object') {
        updated.total = DENOMS.reduce((s, dn) => s + dn * (updated.notes[dn] || 0), 0) + (updated.coins || 0);
      } else if (typeof updated.amount === 'number') {
        updated.total = updated.amount;
      }

      // The daily limit applies to edits made by the operator too (this request's own old amount is not counted)
      const editErr = dailyLimitError(db, { serviceType: reqItem.serviceType, details: updated }, reqItem.id);
      if (editErr) return bad(editErr);

      if (body.customerName !== undefined) {
        reqItem.customerName = String(body.customerName || '').trim().slice(0, 60) || reqItem.customerName;
        changed.push('customerName');
      }
      if (!reqItem.originalDetails) reqItem.originalDetails = JSON.parse(JSON.stringify(reqItem.details));
      reqItem.details = updated;
      reqItem.status = 'PENDING_OPERATOR_VERIFICATION';
      delete reqItem.operatorNotes;
      reqItem.auditTrail = reqItem.auditTrail || [];
      reqItem.auditTrail.push({
        time: new Date().toISOString(),
        action: `Form edited and resubmitted by customer (${[...new Set(changed)].join(', ') || 'no fields'})`,
        actor: 'CUSTOMER'
      });
      saveDb(db);
      return sendJson(res, 200, { message: 'Form updated', request: reqItem });
    }

    // 10e. Public queue for customers: how many are ahead and the estimated wait (no personal details)
    const queueMatch = pathname.match(/^\/api\/csp\/([^\/]+)\/queue$/);
    if (req.method === 'GET' && queueMatch) {
      const db = getDb();
      const csp = db.csps.find(c => c.id === queueMatch[1]);
      if (!csp) return sendJson(res, 404, { error: 'CSP not found' });
      return sendJson(res, 200, buildAdvisor(db, csp, cashOf(db, csp)).public);
    }

    // 14. CSP Locator Agent: chat, customer reports and the map list
    if (req.method === 'POST' && pathname === '/api/locator/chat') {
      if (!rateOk(req)) return sendJson(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });
      const body = await parseJsonBody(req);
      const out = await locatorAgent.handleMessage({
        sessionId: body.sessionId, message: body.message, location: body.location,
        radiusKm: body.radiusKm, deps: locatorDeps()
      });
      if (out.error) return sendJson(res, 400, out);
      // Log the outcome only, never the customer's location or message
      console.log(JSON.stringify({ event: 'locator_turn', mode: out.mode, stop: out.stopReason, steps: out.activity.length, recommended: out.recommended }));
      return sendJson(res, 200, out);
    }

    if (req.method === 'GET' && pathname === '/api/locator/csps') {
      return sendJson(res, 200, cspRepo.listAll().map(c => {
        const s = cspStatus(c, Date.now());
        return { id: c.id, cspCode: c.cspCode, name: c.name, lat: c.lat, lng: c.lng, mock: c.mock, status: { code: s.code, label: s.label, stale: !!s.stale } };
      }));
    }

    if (req.method === 'GET' && pathname === '/api/locator/feedback') {
      const db = getDb();
      let list = db.locatorFeedback || [];
      if (query.cspId) list = list.filter(f => f.cspId === query.cspId);
      return sendJson(res, 200, list);
    }

    if (req.method === 'POST' && pathname === '/api/locator/feedback') {
      if (!rateOk(req)) return sendJson(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });
      const body = await parseJsonBody(req);
      const TYPES = ['CLOSED', 'WRONG_LOCATION', 'HARD_TO_FIND', 'HOURS_WRONG', 'OTHER'];
      const csp = cspRepo.findById(body.cspId);
      if (!csp) return sendJson(res, 400, { error: 'Please choose a valid CSP.' });
      if (!TYPES.includes(body.type)) return sendJson(res, 400, { error: 'Unknown feedback type.' });
      const note = String(body.note || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
      const db = getDb();
      db.locatorFeedback = db.locatorFeedback || [];
      const item = { id: 'LF-' + Date.now().toString(36).toUpperCase(), cspId: csp.id, type: body.type,
        note, status: 'PENDING_REVIEW', createdAt: new Date().toISOString() };
      db.locatorFeedback.unshift(item);
      saveDb(db);
      return sendJson(res, 200, { id: item.id, message: 'Thank you. Our team will review it. Customer reports do not change the official CSP status.' });
    }

    // Operator review of a customer report. Only CONFIRMED reports teach the locator; nothing changes the official status.
    const reviewMatch = pathname.match(/^\/api\/locator\/feedback\/([^\/]+)\/review$/);
    if (req.method === 'POST' && reviewMatch) {
      const body = await parseJsonBody(req);
      if (!['CONFIRMED', 'DISMISSED'].includes(body.decision)) return sendJson(res, 400, { error: 'Decision must be CONFIRMED or DISMISSED.' });
      const dbR = getDb();
      const item = (dbR.locatorFeedback || []).find(f => f.id === reviewMatch[1]);
      if (!item) return sendJson(res, 404, { error: 'Report not found' });
      item.status = body.decision;
      item.reviewedAt = new Date().toISOString();
      saveDb(dbR);
      return sendJson(res, 200, { id: item.id, status: item.status });
    }

    // 11. Feedback list
    if (req.method === 'GET' && pathname === '/api/feedback') {
      const db = getDb();
      let list = db.feedbackList;
      if (query.cspId) list = list.filter(f => f.cspId === query.cspId);
      return sendJson(res, 200, list);
    }

    // 12. Audit Logs
    if (req.method === 'GET' && pathname === '/api/audit-logs') {
      const db = getDb();
      return sendJson(res, 200, db.auditLogs);
    }

    // 12b. Helpdesk alerts raised by the Closure Agent: cases a person must settle (operator login required)
    if (req.method === 'GET' && pathname === '/api/helpdesk/alerts') {
      const db = getDb();
      return sendJson(res, 200, (db.helpdeskAlerts || []).filter(a => !a.handled));
    }
    const alertHandled = pathname.match(/^\/api\/helpdesk\/alerts\/([^\/]+)\/handled$/);
    if (req.method === 'POST' && alertHandled) {
      const dbA = getDb();
      const alert = (dbA.helpdeskAlerts || []).find(a => a.id === alertHandled[1]);
      if (!alert) return sendJson(res, 404, { error: 'Alert not found' });
      alert.handled = true;
      alert.handledAt = new Date().toISOString();
      saveDb(dbA);
      return sendJson(res, 200, { ok: true });
    }

    // 13. Operator Broadcast Notifications for Customers
    if (req.method === 'GET' && pathname === '/api/notifications') {
      const db = getDb();
      db.notifications = db.notifications || [
        {
          id: "NOTIF-1",
          title: "Server & CBS Connectivity Active",
          message: "All SBI CBS servers and AePS services are operating normally across all DLF and Sector 24 kiosks.",
          sender: "SBI Eko Central Helpdesk",
          type: "INFO",
          time: new Date().toISOString()
        }
      ];
      // Broadcast notices go to everyone; customer-specific ones only to that customer's logged-in session
      const bearerN = (req.headers['authorization'] || '').replace('Bearer ', '');
      const sessN = (db.sessions || []).find(x => x.token === bearerN && x.mobile);
      return sendJson(res, 200, db.notifications.filter(n => !n.customerId || (sessN && n.customerId === sessN.mobile)));
    }

    if (req.method === 'POST' && pathname === '/api/notifications') {
      const body = await parseJsonBody(req);
      if (!body.message) return sendJson(res, 400, { error: "Field 'message' is required." });
      const db = getDb();
      db.notifications = db.notifications || [];
      const newNotif = {
        id: "NOTIF-" + Date.now(),
        title: body.title || "Message from Operator",
        message: body.message,
        sender: body.sender || (body.cspName ? `Operator (${body.cspName})` : "CSP Operator"),
        type: body.type || "INFO",
        time: new Date().toISOString()
      };
      db.notifications.unshift(newNotif);
      saveDb(db);
      return sendJson(res, 201, { message: "Notification broadcasted successfully", notification: newNotif });
    }

    // Serve static files from public/ or root if needed
    const publicDir = path.join(__dirname, 'public');
    let filePath = path.join(publicDir, pathname === '/' ? 'customer.html' : pathname);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath);
      const contentType = ext === '.html' ? 'text/html' :
                          ext === '.js' ? 'application/javascript' :
                          ext === '.css' ? 'text/css' :
                          ext === '.json' ? 'application/json' : 'text/plain';
      res.writeHead(200, { 'Content-Type': contentType });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    sendJson(res, 404, { error: `Endpoint ${pathname} not found` });
  } catch (error) {
    console.error("HTTP error:", error);
    sendJson(res, 500, { error: error.message });
  }
});

// Writes a customer notice from the closure agent (same store as the other notices)
function closureNotify(db, n) {
  db.notifications = db.notifications || [];
  db.notifications.unshift({
    id: 'NOTIF-CLOSE-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    customerId: n.customerId, cspId: n.cspId, requestId: n.requestId || null, type: n.type,
    title: n.title, message: n.message, options: n.options || [],
    sender: 'AI Closure Agent', generatedBy: 'AGENT_CLOSURE', time: new Date().toISOString()
  });
}

// Background check every minute: customers are told once when a request passes the 60-minute target
setInterval(() => {
  try {
    const db = getDb();
    let changed = notifyOverdue(db, Date.now(), c => freeCashFor(db, c)) > 0;
    changed = contingency.runContingency(db, Date.now(), c => freeCashFor(db, c), kmBetween, closureNotify) > 0 || changed;
    if (changed) saveDb(db);
  } catch (e) {
    console.error('Background agent check failed:', e.message);
  }
}, 60 * 1000).unref();

// Refuse to start without the data key: the database is never written in plain text
if (!process.env.DATA_KEY) {
  console.error('DATA_KEY is not set. Add it to server/.env (see .env.example) and start again.');
  process.exit(1);
}

server.listen(PORT, () => {
  console.log(`SBI Eko Kiosk AI Platform Server listening on http://localhost:${PORT}`);
});
